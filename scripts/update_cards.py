"""Automated credit card rules & official campaign discovery updater.

Features:
- Multi-period `rulesets` support (appends upcoming periods without overwriting active ones)
- Official-only discovery layer (`data/sources.json`) — no third-party news or forum sources
- SHA-256 content hash caching (`.cache/fetch_cache.json`) to skip unchanged LLM calls
- PDF text extraction (`pypdf`) and optional plain headless Chromium rendering (`--use-playwright`)
- Strict bot/WAF challenge detection without any bypass or evasion attempts
- Smart keyword-preserving section extraction for long bank pages
- Structured diff patches with programmatic `evidence_quote` verification (`gemini-3.6-flash`)
- Rate-limit spacing & graceful quota fallback for Gemini API Free Tier

Usage:
  python scripts/update_cards.py --dry-run
  python scripts/update_cards.py --only-due --use-playwright
  python scripts/update_cards.py --check-all --force-ai
  python scripts/update_cards.py --banks 中國信託,聯邦銀行 --use-playwright
"""

from __future__ import annotations

import argparse
import concurrent.futures
import dataclasses
import datetime as dt
import hashlib
import io
import json
import os
import re
import sys
import time
import unicodedata
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urljoin, urlparse

ROOT = Path(__file__).resolve().parent.parent
CARDS_PATH = ROOT / "data" / "cards.json"
CAMPAIGNS_PATH = ROOT / "data" / "campaigns.json"
SOURCES_PATH = ROOT / "data" / "sources.json"
SCHEMA_PATH = ROOT / "data" / "schemas" / "cards.schema.json"
DEFAULT_CACHE_PATH = ROOT / ".cache" / "fetch_cache.json"

REPORT_PATH = ROOT / "UPDATE_REPORT.md"
OVERDUE_REPORT_PATH = ROOT / "OVERDUE_REPORT.md"
DISCOVERY_REPORT_PATH = ROOT / "DISCOVERY_REPORT.md"
BLOCKED_REPORT_PATH = ROOT / "BLOCKED_REPORT.md"

DEFAULT_GEMINI_MODEL = "gemini-3.6-flash"
DEFAULT_MAX_CHARS = 50000
DEFAULT_MIN_AI_INTERVAL = 13.0  # Stay comfortably under ~5 RPM free-tier limit

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
    )
}
IMMUTABLE_CARD_FIELDS = ("id", "bank", "name", "tier", "network", "sourceUrl")
TAIPEI_TZ = dt.timezone(dt.timedelta(hours=8))

DEFAULT_DISCOVERY_KEYWORDS = (
    "2027",
    "116年",
    "權益",
    "調整",
    "回饋",
    "公告",
    "登錄",
    "優惠",
    "活動",
    "加碼",
    "展延",
    "到期",
)

SECTION_KEYWORDS = (
    "回饋",
    "上限",
    "低消",
    "門檻",
    "排除",
    "不回饋",
    "不列入",
    "期間",
    "活動",
    "登錄",
    "加碼",
    "白名單",
    "指定",
    "2026",
    "2027",
    "115",
    "116",
    "LINE Pay",
    "icash Pay",
    "Pi",
    "街口",
    "悠遊付",
    "Google Pay",
    "Samsung Pay",
    "實體",
    "海外",
    "日本",
    "韓國",
    "藥妝",
    "保費",
    "網購",
    "超商",
)

BOT_CHALLENGE_MARKERS = (
    "botmanager_support@radware.com",
    "radware",
    "cf-chl-bypass",
    "__cf_chl_",
    "attention required! | cloudflare",
    "please verify you are a human",
    "just a moment...",
    "recaptcha",
    "hcaptcha",
    "turnstile",
    "access denied",
)


@dataclasses.dataclass
class FetchResult:
    url: str
    final_url: str = ""
    http_status: int | None = None
    outcome: Literal["ok", "spa_empty", "blocked", "error"] = "error"
    fetch_mode: Literal["requests", "playwright", "pdf"] = "requests"
    content_type: str = ""
    text: str = ""
    links: list[dict[str, str]] = dataclasses.field(default_factory=list)
    content_hash: str = ""
    reason: str = ""


def normalize_for_match(text: str) -> str:
    """Normalize text for stable hashing and verbatim evidence verification."""
    normalized = unicodedata.normalize("NFKC", text or "")
    return re.sub(r"\s+", " ", normalized).strip().lower()


def compute_sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _canonicalize(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {k: _canonicalize(v) for k, v in sorted(obj.items()) if v is not None}
    if isinstance(obj, list):
        return [_canonicalize(item) for item in obj]
    return obj


def _strip_code_fence(text: str) -> str:
    stripped = text.strip()
    if stripped.startswith("```"):
        stripped = re.sub(r"^```(?:json)?\s*", "", stripped)
        stripped = re.sub(r"\s*```$", "", stripped)
    return stripped


def _build_session(retries: int = 2):
    import requests  # type: ignore
    from requests.adapters import HTTPAdapter  # type: ignore
    from urllib3.util.retry import Retry  # type: ignore

    session = requests.Session()
    retry = Retry(
        total=retries,
        backoff_factor=0.8,
        status_forcelist=(429, 500, 502, 503, 504),
        allowed_methods=("GET",),
    )
    adapter = HTTPAdapter(max_retries=retry)
    session.mount("http://", adapter)
    session.mount("https://", adapter)
    session.headers.update(DEFAULT_HEADERS)
    return session


def detect_bot_challenge(
    http_status: int | None, final_url: str, raw_text: str, visible_text: str
) -> str | None:
    """Detect WAF/CAPTCHA/bot-challenge pages so we stop cleanly instead of bypassing."""
    url_lower = (final_url or "").lower()
    raw_lower = (raw_text or "").lower()
    vis_lower = (visible_text or "").lower()

    if "botmanager" in url_lower or "radware" in url_lower:
        return "偵測到 Radware Bot Manager 防護重導"
    if http_status == 202 and len(visible_text.strip()) < 100:
        return "HTTP 202 空白回應（疑似 WAF 驗證挑戰頁）"
    if http_status in (403, 451):
        return f"HTTP {http_status} 拒絕存取（可能封鎖雲端 IP 或受 WAF 防護）"
    for marker in BOT_CHALLENGE_MARKERS:
        if marker in url_lower or marker in vis_lower:
            return f"偵測到反爬蟲／驗證挑戰（命中 `{marker}`）"
        if marker in raw_lower and len(visible_text.strip()) < 600:
            return f"偵測到反爬蟲／驗證頁面（命中 `{marker}`）"
    return None


def extract_html_text_and_links(
    raw_html: str, base_url: str
) -> tuple[str, list[dict[str, str]]]:
    """Extract clean readable text and anchor links from HTML."""
    links: list[dict[str, str]] = []
    seen_hrefs: set[str] = set()
    try:
        from bs4 import BeautifulSoup  # type: ignore

        soup = BeautifulSoup(raw_html, "html.parser")
        for a in soup.find_all("a", href=True):
            href_raw = str(a.get("href", "")).strip()
            if not href_raw or href_raw.startswith(("#", "javascript:", "mailto:", "tel:")):
                continue
            full_url = urljoin(base_url, href_raw)
            title = re.sub(r"\s+", " ", a.get_text(" ", strip=True))
            if not title or full_url in seen_hrefs:
                continue
            seen_hrefs.add(full_url)
            links.append({"title": title[:160], "url": full_url})
        for tag in soup(["script", "style", "noscript", "svg"]):
            tag.decompose()
        text = soup.get_text(separator="\n")
    except ImportError:
        text = re.sub(r"<[^>]+>", "\n", raw_html)

    lines = [line.strip() for line in text.splitlines() if line.strip()]
    return "\n".join(lines), links


def extract_pdf_text(pdf_bytes: bytes) -> str:
    """Extract text from PDF bytes using pypdf."""
    try:
        from pypdf import PdfReader  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "Missing optional PDF dependency 'pypdf'. Run: pip install -r scripts/requirements.txt"
        ) from exc

    reader = PdfReader(io.BytesIO(pdf_bytes))
    chunks: list[str] = []
    for page in reader.pages:
        page_text = page.extract_text() or ""
        cleaned = "\n".join(line.strip() for line in page_text.splitlines() if line.strip())
        if cleaned:
            chunks.append(cleaned)
    return "\n\n".join(chunks)


def extract_relevant_text(text: str, max_chars: int = DEFAULT_MAX_CHARS) -> str:
    """Preserve header/period lines and keyword-rich sections when page exceeds budget."""
    if len(text) <= max_chars:
        return text

    lines = [ln for ln in text.splitlines() if ln.strip()]
    selected_indices: set[int] = set()

    # Always keep top intro lines (card title, validity period, summary)
    for i in range(min(40, len(lines))):
        selected_indices.add(i)

    # Keep keyword-matching lines with +/- 1 line of context
    for i, line in enumerate(lines):
        if any(kw in line for kw in SECTION_KEYWORDS):
            for j in range(max(0, i - 1), min(len(lines), i + 2)):
                selected_indices.add(j)

    kept: list[str] = []
    total_len = 0
    prev_idx = -2
    for i in sorted(selected_indices):
        line = lines[i]
        sep = "\n...\n" if prev_idx >= 0 and i > prev_idx + 1 else "\n"
        addition = (sep if kept else "") + line
        if total_len + len(addition) > max_chars:
            break
        kept.append(addition)
        total_len += len(addition)
        prev_idx = i

    if not kept:
        return text[:max_chars].rsplit("\n", 1)[0]
    return "".join(kept)


def _fetch_with_playwright(url: str, timeout_ms: int = 25000) -> FetchResult:
    """Render a public SPA page using plain headless Chromium (no stealth or bypass)."""
    result = FetchResult(url=url, final_url=url, fetch_mode="playwright")
    try:
        from playwright.sync_api import sync_playwright  # type: ignore
    except ImportError:
        result.outcome = "error"
        result.reason = "未安裝 playwright（可執行 pip install -r scripts/requirements-playwright.txt && playwright install chromium）"
        return result

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            try:
                page = browser.new_page()
                resp = page.goto(url, wait_until="networkidle", timeout=timeout_ms)
                # Give client routers a short moment to hydrate dynamic cards
                page.wait_for_timeout(1200)
                final_url = page.url
                status = resp.status if resp else None
                raw_html = page.content()
                visible_text = page.inner_text("body")
                # On UBOT CardDetail SPA pages, expand visible official "注意事項" modals to read complete terms
                if "card.ubot.com.tw/carddetail/" in (final_url or "").lower():
                    base_norm = normalize_for_match(visible_text)
                    btns = page.locator("button:has-text('注意事項'), a:has-text('注意事項')")
                    cnt = btns.count()
                    for i in range(min(cnt, 3)):
                        try:
                            el = btns.nth(i)
                            if el.is_visible():
                                el.click(timeout=2000)
                                page.wait_for_timeout(400)
                                after_text = page.inner_text("body")
                                if len(after_text) > len(visible_text) + 100 and normalize_for_match(after_text) != base_norm:
                                    visible_text = after_text
                                    base_norm = normalize_for_match(visible_text)
                        except Exception:
                            pass
            finally:
                browser.close()
    except Exception as exc:
        result.outcome = "error"
        result.reason = f"Playwright 渲染失敗：{exc}"
        return result

    result.final_url = final_url
    result.http_status = status
    _, links = extract_html_text_and_links(raw_html, final_url)
    lines = [ln.strip() for ln in visible_text.splitlines() if ln.strip()]
    cleaned = "\n".join(lines)

    challenge = detect_bot_challenge(status, final_url, raw_html, cleaned)
    if challenge:
        result.outcome = "blocked"
        result.reason = challenge
        return result

    if status and status >= 400:
        result.outcome = "error"
        result.reason = f"HTTP {status}"
        return result

    if len(cleaned) < 200:
        result.outcome = "spa_empty"
        result.reason = f"Playwright 渲染後仍僅擷取 {len(cleaned)} 字"
        result.text = cleaned
        return result

    result.outcome = "ok"
    result.text = extract_relevant_text(cleaned)
    result.links = links
    result.content_hash = compute_sha256(normalize_for_match(cleaned))
    return result


def fetch_official_page(
    url: str,
    render_mode: str = "auto",
    use_playwright: bool = False,
    verify_ssl: bool = True,
) -> FetchResult:
    """Fetch an official bank/payment URL (HTML, PDF, or SPA via plain Playwright fallback)."""
    if render_mode == "playwright":
        if use_playwright:
            return _fetch_with_playwright(url)
        return FetchResult(
            url=url,
            final_url=url,
            outcome="spa_empty",
            fetch_mode="requests",
            reason="此頁面標記為 SPA，需加上 --use-playwright 渲染",
        )

    result = FetchResult(url=url, final_url=url, fetch_mode="requests")
    try:
        with _build_session() as session:
            resp = session.get(url, timeout=25, verify=verify_ssl, allow_redirects=True)
            status = resp.status_code
            final_url = resp.url
            ctype = (resp.headers.get("Content-Type") or "").lower()
            is_pdf = "application/pdf" in ctype or urlparse(final_url).path.lower().endswith(".pdf")
            result.http_status = status
            result.final_url = final_url
            result.content_type = ctype

            if is_pdf:
                if status >= 400:
                    result.outcome = "error"
                    result.reason = f"PDF HTTP {status}"
                    return result
                result.fetch_mode = "pdf"
                pdf_text = extract_pdf_text(resp.content)
                result.outcome = "ok" if len(pdf_text) >= 50 else "spa_empty"
                result.text = extract_relevant_text(pdf_text)
                result.content_hash = compute_sha256(normalize_for_match(pdf_text))
                if result.outcome != "ok":
                    result.reason = f"PDF 僅擷取 {len(pdf_text)} 字（可能為掃描圖檔）"
                return result

            resp.encoding = resp.apparent_encoding or "utf-8"
            raw_html = resp.text
    except Exception as exc:
        result.outcome = "error"
        result.reason = f"連線失敗：{exc}"
        return result

    cleaned, links = extract_html_text_and_links(raw_html, final_url)
    challenge = detect_bot_challenge(status, final_url, raw_html, cleaned)
    if challenge:
        result.outcome = "blocked"
        result.reason = challenge
        return result

    if status >= 400:
        result.outcome = "error"
        result.reason = f"HTTP {status}"
        return result

    if len(cleaned) < 250:
        if use_playwright and render_mode == "auto":
            return _fetch_with_playwright(url)
        result.outcome = "spa_empty"
        result.reason = f"僅擷取 {len(cleaned)} 字（疑似 SPA 動態載入或空白頁）"
        result.text = cleaned
        result.links = links
        return result

    result.outcome = "ok"
    result.text = extract_relevant_text(cleaned)
    result.links = links
    result.content_hash = compute_sha256(normalize_for_match(cleaned))
    return result


def get_card_latest_valid_until(card: dict) -> str:
    rulesets = card.get("rulesets") or []
    if rulesets:
        return max(rs.get("validUntil", "") for rs in rulesets)
    return card.get("validUntil", "")


def get_card_active_valid_until(card: dict, today: dt.date) -> tuple[str, bool]:
    """Return (validUntil, is_expired) for the card period covering today."""
    today_str = today.isoformat()
    rulesets = card.get("rulesets") or []
    if not rulesets:
        vu = card.get("validUntil", "")
        try:
            return vu, dt.date.fromisoformat(vu) < today
        except ValueError:
            return vu, True

    sorted_rs = sorted(
        rulesets, key=lambda r: (r.get("validFrom", ""), r.get("validUntil", ""))
    )
    active = [
        rs
        for rs in sorted_rs
        if rs.get("validFrom", "") <= today_str <= rs.get("validUntil", "")
    ]
    if active:
        return active[-1]["validUntil"], False

    past = [rs for rs in sorted_rs if rs.get("validUntil", "") < today_str]
    if past:
        return max(rs["validUntil"] for rs in past), True

    # Future-only ruleset
    return sorted_rs[0]["validUntil"], False


def check_expiring_cards(cards: list[dict], today: dt.date) -> list[str]:
    warnings: list[str] = []
    for card in cards:
        vu, _ = get_card_active_valid_until(card, today)
        try:
            exp = dt.date.fromisoformat(vu)
        except ValueError:
            warnings.append(
                f"- `{card['id']}` ({card['name']}): `validUntil` 格式異常 (`{vu}`)"
            )
            continue
        days_left = (exp - today).days
        if days_left < 0:
            warnings.append(
                f"- ⚠️ `{card['id']}` ({card['bank']} {card['name']}): 已於 `{vu}` 到期（逾期 {-days_left} 天）"
            )
        elif days_left <= 30:
            warnings.append(
                f"- ⏳ `{card['id']}` ({card['bank']} {card['name']}): 將於 `{vu}` 到期（剩 {days_left} 天）"
            )
    return warnings


def check_expiring_campaigns(campaigns: list[dict], today: dt.date) -> list[str]:
    warnings: list[str] = []
    for camp in campaigns:
        end_str = camp.get("spendPeriod", {}).get("end", "")
        try:
            exp = dt.date.fromisoformat(end_str)
        except ValueError:
            warnings.append(
                f"- `{camp['id']}` ({camp['title']}): `spendPeriod.end` 格式異常 (`{end_str}`)"
            )
            continue
        days_left = (exp - today).days
        if days_left < 0:
            warnings.append(
                f"- ⚠️ `{camp['id']}` ({camp['title']}): 已於 `{end_str}` 結束（逾期 {-days_left} 天）"
            )
        elif days_left <= 30:
            warnings.append(
                f"- ⏳ `{camp['id']}` ({camp['title']}): 將於 `{end_str}` 結束（剩 {days_left} 天）"
            )
    return warnings


def is_card_due(card: dict, today: dt.date, due_days: int = 14) -> bool:
    vu, is_expired = get_card_active_valid_until(card, today)
    if is_expired:
        return True
    try:
        exp = dt.date.fromisoformat(vu)
    except ValueError:
        return True
    return (exp - today).days <= due_days


def find_overdue_cards(
    cards: list[dict], today: dt.date, alert_days: int = 5
) -> list[tuple[dict, str, int]]:
    overdue: list[tuple[dict, str, int]] = []
    for card in cards:
        vu, is_expired = get_card_active_valid_until(card, today)
        if not is_expired:
            continue
        try:
            exp = dt.date.fromisoformat(vu)
        except ValueError:
            continue
        overdue_days = (today - exp).days
        if overdue_days > alert_days:
            overdue.append((card, vu, overdue_days))
    return overdue


def load_cache(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {"page_hashes": {}, "bank_hashes": {}, "source_seen_links": {}}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError("cache root must be dict")
        data.setdefault("page_hashes", {})
        data.setdefault("bank_hashes", {})
        data.setdefault("source_seen_links", {})
        return data
    except Exception:
        return {"page_hashes": {}, "bank_hashes": {}, "source_seen_links": {}}


def save_cache(path: Path, cache: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


NOISY_LINK_MARKERS = (
    "約定條款",
    "申請書",
    "個資",
    "gdpr",
    "feeinfo",
    "ebillagreement",
    "機場接送",
    "貴賓室",
    "道路救援",
    "ezca.pdf",
    "ubclause.pdf",
    "ub-easyclause.pdf",
    "application.pdf",
)

def _is_noisy_link(title: str, url: str) -> bool:
    combined = f"{title} {url}".lower()
    return any(marker in combined for marker in NOISY_LINK_MARKERS)


def _host_matches_allowed(url: str, allowed_domains: list[str]) -> bool:
    host = (urlparse(url).hostname or "").lower()
    if not host:
        return False
    for domain in allowed_domains:
        d = domain.lower().lstrip(".")
        if host == d or host.endswith("." + d):
            return True
    return False


def discover_official_updates(
    sources: list[dict],
    cache: dict[str, Any],
    use_playwright: bool,
    verify_ssl: bool,
) -> tuple[list[dict[str, Any]], list[FetchResult], list[str]]:
    """Scan official bank/payment pages for newly added announcements/PDFs and content changes."""
    enabled = [s for s in sources if s.get("enabled")]
    if not enabled:
        return [], [], []

    def _run_fetch(src: dict) -> tuple[dict, FetchResult]:
        res = fetch_official_page(
            src["url"],
            render_mode=src.get("renderMode", "auto"),
            use_playwright=use_playwright,
            verify_ssl=verify_ssl,
        )
        return src, res

    prev_page_hashes: dict[str, str] = cache.setdefault("page_hashes", {})
    prev_seen_links: dict[str, list[str]] = cache.setdefault("source_seen_links", {})

    findings: list[dict[str, Any]] = []
    fetch_results: list[FetchResult] = []
    logs: list[str] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(_run_fetch, enabled))

    for src, res in results:
        fetch_results.append(res)
        sid = src["id"]
        if res.outcome != "ok":
            icon = "🚧" if res.outcome == "blocked" else "⚠️"
            logs.append(f"- {icon} [{src['name']}] {res.url}（{res.outcome}：{res.reason}）")
            continue

        logs.append(
            f"- ✅ [{src['name']}] {res.url}（{res.fetch_mode}, {len(res.text)} 字, {len(res.links)} 連結）"
        )
        allowed = src.get("allowedDomains") or [urlparse(src["url"]).hostname or ""]
        keywords = tuple(src.get("keywords") or DEFAULT_DISCOVERY_KEYWORDS)
        max_links = int(src.get("maxLinks", 20))

        matched_links: list[dict[str, str]] = []
        for link in res.links:
            lurl = link["url"]
            title = link["title"]
            if not _host_matches_allowed(lurl, allowed):
                continue
            if _is_noisy_link(title, lurl):
                continue
            is_pdf = urlparse(lurl).path.lower().endswith(".pdf")
            kw_hit = any(kw.lower() in title.lower() or kw.lower() in lurl.lower() for kw in keywords)
            if kw_hit or (is_pdf and any(k in title for k in ("權益", "回饋", "公告", "活動", "2027", "116"))):
                matched_links.append(link)

        seen_set = set(prev_seen_links.get(sid, []))
        is_first_seed = sid not in prev_seen_links
        new_links = [lk for lk in matched_links if lk["url"] not in seen_set]
        old_hash = prev_page_hashes.get(sid)
        page_changed = bool(old_hash and res.content_hash and old_hash != res.content_hash)

        # Always keep the latest seen URL list bounded (max 300 URLs)
        updated_seen = list(dict.fromkeys(list(seen_set) + [lk["url"] for lk in matched_links]))[-300:]
        prev_seen_links[sid] = updated_seen
        if res.content_hash:
            prev_page_hashes[sid] = res.content_hash

        # On first run, report only strong 2027/PDF clues to avoid overwhelming with old baseline links
        if is_first_seed:
            urgent_seed = [
                lk
                for lk in matched_links
                if ("2027" in lk["title"] or "116" in lk["title"] or lk["url"].lower().endswith(".pdf"))
            ][:max_links]
            if urgent_seed:
                findings.append(
                    {
                        "source": src,
                        "pageChanged": False,
                        "newLinks": urgent_seed,
                        "note": "首次建立官方基準線，列出含 2027／116／PDF 的官方連結供核對",
                    }
                )
        elif page_changed or new_links:
            findings.append(
                {
                    "source": src,
                    "pageChanged": page_changed,
                    "newLinks": new_links[:max_links],
                    "note": "官方頁面內容或連結有異動" if page_changed else "偵測到新增符合關鍵字的官方連結",
                }
            )

    return findings, fetch_results, logs


def verify_evidence_quote(quote: str, haystack_texts: list[str]) -> bool:
    """Verify an LLM-cited evidence quote actually appears in the fetched official text."""
    nq = normalize_for_match(quote)
    if len(nq) < 6:
        return False
    for raw in haystack_texts:
        if nq in normalize_for_match(raw):
            return True
    return False


def _build_patch_schema(single_required: bool = False) -> dict[str, Any]:
    """Build strict JSON schema for Gemini structured patch output (google-genai compatible)."""
    from pydantic import BaseModel, Field

    class ActiveScheduleModel(BaseModel):
        evenDaysOnly: bool | None = None
        weekdays: list[int] | None = None
        monthDays: list[int] | None = None
        label: str

    class CardRuleModel(BaseModel):
        name: str
        region: list[str]
        categories: list[str]
        merchants: list[str]
        excludedMerchants: list[str] | None = None
        channel: Literal["any", "physical", "online"] | None = None
        paymentMethods: list[
            Literal[
                "實體卡",
                "線上刷卡",
                "LINE Pay",
                "Pi 拍錢包",
                "街口支付",
                "icash Pay",
                "悠遊付",
                "Google Pay",
                "Samsung Pay",
            ]
        ]
        rate: float
        capRate: float | None = None
        monthlyCap: float | None = None
        minSpend: float | None = None
        monthlyMinSpend: float | None = None
        requiresRegistration: bool
        newUserOnly: bool | None = None
        activeSchedule: ActiveScheduleModel | None = None
        notes: list[str]

    class CardRulesetModel(BaseModel):
        validFrom: str = Field(description="YYYY-MM-DD")
        validUntil: str = Field(description="YYYY-MM-DD")
        label: str | None = None
        sourceUrl: str | None = None
        excludedCategories: list[str] | None = None
        prerequisites: list[str] | None = None
        rules: list[CardRuleModel] = Field(min_length=1)

    class ChangeEvidenceModel(BaseModel):
        field: str = Field(description="異動欄位名稱，例如 rate / monthlyCap / merchants / validUntil")
        old_value: str
        new_value: str
        effective_from: str = Field(description="生效日期 YYYY-MM-DD 或說明")
        evidence_quote: str = Field(description="從官網文字逐字複製的原文片段（至少 6 字，不可改寫）")
        source_url: str

    if single_required:
        class RequiredSingleCardPatch(BaseModel):
            card_id: str
            action: Literal["add_ruleset", "update_ruleset"]
            summary: str
            proposed_ruleset: CardRulesetModel = Field(
                description="必填！完整的新期別或更新後期別 ruleset，不可省略或填 null"
            )
            changes: list[ChangeEvidenceModel] = Field(
                min_length=1,
                description="必填！至少 1 筆含逐字 evidence_quote 的證據",
            )

        return RequiredSingleCardPatch.model_json_schema()

    class CardPatchModel(BaseModel):
        card_id: str
        action: Literal[
            "no_change",
            "not_yet_updated",
            "needs_manual_review",
            "add_ruleset",
            "update_ruleset",
        ]
        summary: str
        proposed_ruleset: CardRulesetModel | None = Field(
            default=None,
            description="若 action 為 add_ruleset 或 update_ruleset，必須填寫完整 proposed_ruleset（不可為 null）",
        )
        changes: list[ChangeEvidenceModel] = Field(
            default_factory=list,
            description="若 action 為 add_ruleset 或 update_ruleset，必須附上至少 1 筆逐字 evidence_quote",
        )

    class BankPatchResponse(BaseModel):
        changelog: str = Field(description="Markdown 格式的銀行變更摘要")
        patches: list[CardPatchModel]

    return BankPatchResponse.model_json_schema()


def _strip_none_recursive(obj: Any) -> Any:
    """Drop optional None keys so CardRuleset conforms strictly to JSON Schema."""
    if isinstance(obj, dict):
        cleaned: dict[str, Any] = {}
        for k, v in obj.items():
            if v is None:
                # Preserve explicit nullable fields required by cards.schema.json
                if k in ("monthlyCap",):
                    cleaned[k] = None
                continue
            cleaned[k] = _strip_none_recursive(v)
        return cleaned
    if isinstance(obj, list):
        return [_strip_none_recursive(item) for item in obj]
    return obj


def _normalize_ruleset_for_schema(rs: dict[str, Any]) -> dict[str, Any]:
    cleaned = _strip_none_recursive(rs)
    if "rules" in cleaned and isinstance(cleaned["rules"], list):
        for r in cleaned["rules"]:
            if isinstance(r, dict):
                r.setdefault("monthlyCap", None)
                r.setdefault("notes", [])
    return cleaned


def _rulesets_overlap(rs_list: list[dict[str, Any]]) -> str | None:
    sorted_rs = sorted(
        rs_list, key=lambda r: (r.get("validFrom", ""), r.get("validUntil", ""))
    )
    for i, rs in enumerate(sorted_rs):
        vf = rs.get("validFrom", "")
        vu = rs.get("validUntil", "")
        if not vf or not vu or vf > vu:
            return f"期別起迄無效 ({vf}..{vu})"
        names = [r.get("name", "") for r in rs.get("rules", [])]
        if len(set(names)) != len(names):
            return f"期別 ({vf}..{vu}) 內有重複規則名稱"
        if i > 0:
            prev_vu = sorted_rs[i - 1].get("validUntil", "")
            if vf <= prev_vu:
                return f"期別區間重疊：{prev_vu} >= {vf}"
    return None


def _is_quota_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return "429" in msg or "resource_exhausted" in msg or "quota" in msg


DEFAULT_EXTRA_PAGE_CHARS = 12000


def _collect_bank_extra_pages(
    bank: str,
    bank_cards: list[dict],
    primary_urls: set[str],
    sources: list[dict],
    disc_results_by_url: dict[str, FetchResult],
    discovery_findings: list[dict[str, Any]],
) -> tuple[dict[str, FetchResult], list[dict[str, str]]]:
    """Gather supplementary official discovery pages & new announcement links for a bank."""
    bank_card_ids = {c["id"] for c in bank_cards}
    related_source_ids: set[str] = set()
    extra_pages: dict[str, FetchResult] = {}
    for src in sources:
        if not src.get("enabled"):
            continue
        rel_ids = set(src.get("relatedCardIds") or [])
        if src.get("bank") == bank or (rel_ids & bank_card_ids):
            related_source_ids.add(src["id"])
            url = src.get("url", "")
            if url and url not in primary_urls and url in disc_results_by_url:
                res = disc_results_by_url[url]
                if res.outcome == "ok" and res.text:
                    extra_pages[url] = res

    extra_links: list[dict[str, str]] = []
    seen_link_urls: set[str] = set()
    for finding in discovery_findings:
        src = finding.get("source", {})
        if src.get("id") in related_source_ids:
            for lk in finding.get("newLinks") or []:
                lurl = lk.get("url", "")
                if lurl and lurl not in seen_link_urls:
                    seen_link_urls.add(lurl)
                    extra_links.append(lk)
    return extra_pages, extra_links[:20]


def _format_extra_context(
    extra_pages: dict[str, FetchResult],
    extra_links: list[dict[str, str]],
) -> str:
    sections: list[str] = []
    if extra_pages:
        trimmed = {
            url: extract_relevant_text(res.text, max_chars=DEFAULT_EXTRA_PAGE_CHARS)
            for url, res in extra_pages.items()
        }
        sections.append(
            "補充官方公告／活動頁文字內容（僅供輔助查核，不可憑此覆寫無關卡別）：\n"
            + json.dumps(trimmed, ensure_ascii=False)
        )
    if extra_links:
        sections.append(
            "官方發現層偵測到的新公告／PDF 連結（如官網條款僅位於 PDF／子頁未在上方文字內，請將 action 設為 `needs_manual_review` 並於 summary 列出）：\n"
            + json.dumps(extra_links, ensure_ascii=False)
        )
    return "\n\n".join(sections)


def _patch_needs_single_retry(patch: dict[str, Any]) -> bool:
    action = patch.get("action")
    if action not in ("add_ruleset", "update_ruleset"):
        return False
    proposed = patch.get("proposed_ruleset")
    changes = patch.get("changes") or []
    return (not isinstance(proposed, dict)) or (not changes)


def call_gemini_patch_batch(
    bank: str,
    bank_cards: list[dict],
    page_results: dict[str, FetchResult],
    today_str: str,
    model_name: str,
    schema: dict[str, Any],
    extra_pages: dict[str, FetchResult] | None = None,
    extra_links: list[dict[str, str]] | None = None,
) -> tuple[str, list[dict[str, Any]]]:
    """Ask Gemini for structured diff patches + verbatim evidence quotes (no deprecated temperature)."""
    from google import genai  # type: ignore
    from google.genai import types  # type: ignore

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY environment variable is not set.")

    client = genai.Client(api_key=api_key)
    bank_pages = {
        c["sourceUrl"]: page_results[c["sourceUrl"]].text
        for c in bank_cards
        if c["sourceUrl"] in page_results and page_results[c["sourceUrl"]].outcome == "ok"
    }
    extra_context = _format_extra_context(extra_pages or {}, extra_links or [])

    system_instruction = (
        "你是嚴謹的台灣信用卡權益查核助理。你只根據提供的「銀行官網文字」輸出結構化差異補丁（patch），"
        "絕對不可憑記憶編造數字或修改沒有原文依據的欄位。所有 `evidence_quote` 必須從官網文字中逐字複製（不可改寫）。"
        "嚴格排除新戶優惠、Apple Pay / iOS 限定規則，以及悠遊卡／一卡通／icash2.0 自動加值規則。"
    )

    prompt = f"""今天日期為 {today_str}。目前查核銀行：【{bank}】（共 {len(bank_cards)} 張卡）。

請逐卡比對「現有卡片 JSON（採多期 `rulesets` 格式）」與「最新抓取的銀行官網文字」，針對每張卡回傳一個 patch：

動作 `action` 規範：
1. `no_change`：官網內容與現行 rulesets 完全一致，無需變更（`proposed_ruleset` 留 null）。
2. `not_yet_updated`：官網仍僅載明舊期別（或寫「籌備中／即將公告」），尚未公布新期別（`proposed_ruleset` 留 null）。
3. `needs_manual_review`：官網文字不完整、未抓到關鍵條款、或有模糊難以自動轉換之處（`proposed_ruleset` 留 null）。
4. `add_ruleset`：官網已公布**尚未收錄的新期別**（例如在 12 月提前公告 2027-01-01 起的新權益），請保留既有期別不動，只把「新期別」放在 `proposed_ruleset`（不可與既有期別日期重疊）。
5. `update_ruleset`：官網修改了**既有期別**的規則（回饋率、上限、低消、排除項目、白名單店家），請將更新後的該期別放在 `proposed_ruleset`（`validFrom` 與 `validUntil` 必須對應原期別）。

重要規則：
- 保留原本每張卡的 `id`、`bank`、`name`、`tier`、`network`、`sourceUrl`，只輸出 `card_id` 對應的 patch。
- **若 `action` 為 `add_ruleset` 或 `update_ruleset`，必須在該 patch 中完整輸出 `proposed_ruleset` 物件與至少 1 筆含逐字 `evidence_quote`（至少 6 字）的 `changes` 陣列，絕對不可只寫在 `changelog` 文字摘要而把 `proposed_ruleset` 留 null！**
- 嚴格排除新戶禮、Apple Pay / iOS 限定與電子票證自動加值。僅保留：實體卡、線上刷卡、LINE Pay、Pi 拍錢包、街口支付、icash Pay、悠遊付、Google Pay、Samsung Pay。
- 若有白名單增減，請在 `changes` 與 `changelog` 明確列出增減店家。
- `proposed_ruleset` 需符合以下 cardRuleset schema：
{json.dumps(schema["definitions"]["cardRuleset"], ensure_ascii=False)}

現有卡片 JSON：
{json.dumps(bank_cards, ensure_ascii=False, indent=2)}

最新官網文字內容（依 sourceUrl 分組）：
{json.dumps(bank_pages, ensure_ascii=False)}
{("\n" + extra_context) if extra_context else ""}
"""

    response = client.models.generate_content(
        model=model_name,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_json_schema=_build_patch_schema(single_required=False),
        ),
    )
    parsed = json.loads(_strip_code_fence(response.text or ""))
    changelog = str(parsed.get("changelog", f"### {bank}\n- 無變更摘要"))
    patches = parsed.get("patches")
    if not isinstance(patches, list):
        raise RuntimeError(f"Gemini returned invalid patches list for {bank}.")
    return changelog, patches


def call_gemini_patch_single_card(
    card: dict,
    intended_action: str,
    intended_summary: str,
    page_results: dict[str, FetchResult],
    today_str: str,
    model_name: str,
    schema: dict[str, Any],
    extra_pages: dict[str, FetchResult] | None = None,
    extra_links: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Retry a single card with a strict non-nullable proposed_ruleset schema."""
    from google import genai  # type: ignore
    from google.genai import types  # type: ignore

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY environment variable is not set.")

    client = genai.Client(api_key=api_key)
    card_page_text = page_results[card["sourceUrl"]].text
    extra_context = _format_extra_context(extra_pages or {}, extra_links or [])

    system_instruction = (
        "你是嚴謹的台灣信用卡權益查核助理。本次只針對單一卡片輸出完整且必填的結構化補丁，"
        "絕對不可將 `proposed_ruleset` 留空或編造沒有官網原文依據的數字。"
        "所有 `evidence_quote` 必須從官網文字中逐字複製（至少 6 字，不可改寫）。"
        "嚴格排除新戶優惠、Apple Pay / iOS 限定規則，以及悠遊卡／一卡通／icash2.0 自動加值規則。"
    )

    prompt = f"""今天日期為 {today_str}。前一批次回應已判定卡片 `{card['id']}`（{card['bank']} {card['name']}）需要執行 `{intended_action}`，但漏填了必填的 `proposed_ruleset` 或 `changes`。
前次摘要：{intended_summary}

請**只針對這 1 張卡**重新輸出完整物件，且必須符合以下要求：
- `action` 必須為 `{intended_action}`（只允許 `add_ruleset` 或 `update_ruleset`）。
- `proposed_ruleset` **必填不可為 null**：完整包含 `validFrom`、`validUntil`、`label`、`sourceUrl`、`rules`（至少 1 條規則；若為 `update_ruleset`，`validFrom` 與 `validUntil` 必須與現有對應期別完全一致；若為 `add_ruleset`，不可與既有期別重疊）。
- `changes` **必填且至少 1 筆**，每筆必須含逐字複製自下方官網文字的 `evidence_quote`（至少 6 字）。
- `proposed_ruleset` 需符合 cardRuleset schema：
{json.dumps(schema["definitions"]["cardRuleset"], ensure_ascii=False)}

現有單卡 JSON：
{json.dumps(card, ensure_ascii=False, indent=2)}

該卡官網文字（`{card['sourceUrl']}`）：
{card_page_text}
{("\n" + extra_context) if extra_context else ""}
"""

    response = client.models.generate_content(
        model=model_name,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_json_schema=_build_patch_schema(single_required=True),
        ),
    )
    parsed = json.loads(_strip_code_fence(response.text or ""))
    if not isinstance(parsed, dict):
        raise RuntimeError(f"Gemini returned invalid single-card patch for {card['id']}.")
    parsed.setdefault("card_id", card["id"])
    return parsed


def apply_verified_patches(
    bank: str,
    bank_cards: list[dict],
    patches: list[dict[str, Any]],
    page_results: dict[str, FetchResult],
    full_schema: dict[str, Any],
) -> tuple[dict[str, dict], list[str], list[str], list[str]]:
    """Verify evidence quotes and apply safe patches.

    Returns (updated_cards_by_id, diff_lines, unverified_alerts, applied_card_ids).
    """
    import jsonschema  # type: ignore

    validator = jsonschema.Draft7Validator(
        full_schema, format_checker=jsonschema.FormatChecker()
    )
    orig_by_id = {c["id"]: c for c in bank_cards}
    updated_by_id: dict[str, dict] = {c["id"]: json.loads(json.dumps(c)) for c in bank_cards}
    diff_lines: list[str] = []
    unverified_alerts: list[str] = []
    applied_card_ids: list[str] = []

    haystacks_by_bank = [
        res.text for res in page_results.values() if res.outcome == "ok" and res.text
    ]

    for patch in patches:
        cid = patch.get("card_id")
        if cid not in orig_by_id:
            unverified_alerts.append(f"- ⚠️ {bank}: AI 回傳未知卡別 `{cid}`，已略過。")
            continue

        card = updated_by_id[cid]
        action = patch.get("action", "needs_manual_review")
        summary = patch.get("summary", "").strip()
        changes = patch.get("changes") or []

        if action in ("no_change", "not_yet_updated", "needs_manual_review"):
            icon = {"no_change": "✅", "not_yet_updated": "⏳", "needs_manual_review": "🔍"}[action]
            diff_lines.append(f"- {icon} **{card['name']}** (`{cid}`)：{summary or action}")
            continue

        proposed = patch.get("proposed_ruleset")
        if not isinstance(proposed, dict):
            unverified_alerts.append(
                f"- ⚠️ **{card['name']}** (`{cid}`)：動作為 `{action}` 但缺少 `proposed_ruleset`，已暫緩寫入。"
            )
            continue

        # Programmatic evidence verification
        if not changes:
            unverified_alerts.append(
                f"- ⚠️ **{card['name']}** (`{cid}`)：未提供 `changes` 原文證據，已暫緩自動寫入（{summary}）。"
            )
            continue

        failed_quotes: list[str] = []
        verified_rows: list[str] = []
        for ch in changes:
            quote = str(ch.get("evidence_quote", "")).strip()
            src_url = str(ch.get("source_url", "")).strip()
            src_texts = (
                [page_results[src_url].text]
                if src_url in page_results and page_results[src_url].outcome == "ok"
                else haystacks_by_bank
            )
            ok = verify_evidence_quote(quote, src_texts)
            if not ok:
                failed_quotes.append(quote or "<空白>")
            else:
                verified_rows.append(
                    f"  - `{ch.get('field')}`：`{ch.get('old_value')}` → **`{ch.get('new_value')}`**"
                    f"（生效：{ch.get('effective_from')}）｜原文：「{quote[:120]}」"
                )

        if failed_quotes:
            unverified_alerts.append(
                f"- ⚠️ **{card['name']}** (`{cid}`)：{len(failed_quotes)} 筆證據原文未通過核對，已暫緩自動寫入。\n"
                + "\n".join(f"  - 未命中原文：「{q[:120]}」" for q in failed_quotes[:5])
            )
            continue

        cleaned_rs = _normalize_ruleset_for_schema(proposed)
        candidate = json.loads(json.dumps(card))
        rulesets = list(candidate.get("rulesets") or [])

        if action == "add_ruleset":
            rulesets.append(cleaned_rs)
        elif action == "update_ruleset":
            target_vf = cleaned_rs.get("validFrom")
            target_vu = cleaned_rs.get("validUntil")
            replaced = False
            for idx, existing in enumerate(rulesets):
                if (
                    existing.get("validFrom") == target_vf
                    and existing.get("validUntil") == target_vu
                ):
                    rulesets[idx] = cleaned_rs
                    replaced = True
                    break
            if not replaced:
                unverified_alerts.append(
                    f"- ⚠️ **{card['name']}** (`{cid}`)：`update_ruleset` 找不到對應期別 `{target_vf}..{target_vu}`，已暫緩寫入。"
                )
                continue
        else:
            continue

        overlap_err = _rulesets_overlap(rulesets)
        if overlap_err:
            unverified_alerts.append(
                f"- ⚠️ **{card['name']}** (`{cid}`)：期別驗證失敗（{overlap_err}），已暫緩寫入。"
            )
            continue

        rulesets.sort(key=lambda r: (r.get("validFrom", ""), r.get("validUntil", "")))
        candidate["rulesets"] = rulesets
        candidate["validUntil"] = max(rs["validUntil"] for rs in rulesets)
        for field in IMMUTABLE_CARD_FIELDS:
            candidate[field] = orig_by_id[cid][field]

        schema_errors = list(validator.iter_errors([candidate]))
        if schema_errors:
            first_err = schema_errors[0].message
            unverified_alerts.append(
                f"- ⚠️ **{card['name']}** (`{cid}`)：Schema 驗證未通過（{first_err}），已暫緩寫入。"
            )
            continue

        updated_by_id[cid] = candidate
        applied_card_ids.append(cid)
        diff_lines.append(
            f"- 🆕 **{card['name']}** (`{cid}`) — `{action}`（{cleaned_rs['validFrom']} ～ {cleaned_rs['validUntil']}）：{summary}"
        )
        diff_lines.extend(verified_rows)

    return updated_by_id, diff_lines, unverified_alerts, applied_card_ids


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Automated multi-period cards.json updater & official discovery monitor"
    )
    parser.add_argument("--dry-run", action="store_true", help="Fetch URLs & check expiration without calling Gemini")
    parser.add_argument("--insecure", action="store_true", help="Skip TLS verification (not recommended)")
    parser.add_argument("--only-due", action="store_true", help="Only run AI check on cards due within --due-days or whose page hash changed")
    parser.add_argument("--check-all", action="store_true", help="Check all cards regardless of due window (still respects hash cache)")
    parser.add_argument("--force-ai", action="store_true", help="Ignore SHA-256 bank hash cache when calling Gemini")
    parser.add_argument("--use-playwright", action="store_true", help="Enable plain headless Chromium fallback for SPA pages")
    parser.add_argument("--skip-discovery", action="store_true", help="Skip official announcement discovery (data/sources.json)")
    parser.add_argument("--banks", type=str, default="", help="Comma-separated bank filter (e.g. 中國信託,聯邦銀行)")
    parser.add_argument("--due-days", type=int, default=14, help="Days before validUntil to mark as due (default: 14)")
    parser.add_argument("--overdue-alert-days", type=int, default=5, help="Days past validUntil before emitting OVERDUE_REPORT.md")
    parser.add_argument("--cache-path", type=str, default=str(DEFAULT_CACHE_PATH), help="Path to SHA-256 fetch cache JSON")
    parser.add_argument("--model", type=str, default="", help=f"Gemini model override (default: GEMINI_MODEL env or {DEFAULT_GEMINI_MODEL})")
    parser.add_argument("--min-ai-interval", type=float, default=DEFAULT_MIN_AI_INTERVAL, help="Minimum seconds between Gemini calls")
    args = parser.parse_args()

    cards: list[dict] = json.loads(CARDS_PATH.read_text(encoding="utf-8"))
    campaigns: list[dict] = (
        json.loads(CAMPAIGNS_PATH.read_text(encoding="utf-8"))
        if CAMPAIGNS_PATH.exists()
        else []
    )
    sources: list[dict] = (
        json.loads(SOURCES_PATH.read_text(encoding="utf-8"))
        if SOURCES_PATH.exists()
        else []
    )
    schema: dict[str, Any] = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    today = dt.datetime.now(TAIPEI_TZ).date()
    cache_path = Path(args.cache_path)
    cache = load_cache(cache_path)

    model_name = (
        args.model.strip()
        or os.environ.get("GEMINI_MODEL", "").strip()
        or DEFAULT_GEMINI_MODEL
    )

    exp_warnings = check_expiring_cards(cards, today)
    camp_warnings = check_expiring_campaigns(campaigns, today)
    bank_filter = {b.strip() for b in args.banks.split(",") if b.strip()}

    candidate_cards = [
        c for c in cards if (not bank_filter or c["bank"] in bank_filter)
    ]

    # 1. Official-only Discovery Layer
    discovery_findings: list[dict[str, Any]] = []
    disc_results_by_url: dict[str, FetchResult] = {}
    discovery_logs: list[str] = []
    blocked_items: list[FetchResult] = []

    if not args.skip_discovery and sources:
        filtered_sources = [
            s
            for s in sources
            if (not bank_filter or s.get("bank") in bank_filter)
        ]
        discovery_findings, disc_results, discovery_logs = discover_official_updates(
            filtered_sources,
            cache,
            use_playwright=args.use_playwright,
            verify_ssl=not args.insecure,
        )
        for res in disc_results:
            if res.outcome == "ok":
                disc_results_by_url[res.url] = res
            elif res.outcome in ("blocked", "spa_empty", "error"):
                blocked_items.append(res)

    # 2. Card Official Pages Fetch
    target_cards = (
        [c for c in candidate_cards if is_card_due(c, today, args.due_days)]
        if args.only_due and not args.check_all
        else candidate_cards
    )
    # In --only-due mode, also pick up cards whose bank discovery page just changed!
    changed_card_ids: set[str] = set()
    for f in discovery_findings:
        if f.get("pageChanged") or f.get("newLinks"):
            for cid in f["source"].get("relatedCardIds") or []:
                changed_card_ids.add(cid)
    if args.only_due and not args.check_all and changed_card_ids:
        existing_ids = {c["id"] for c in target_cards}
        for c in candidate_cards:
            if c["id"] in changed_card_ids and c["id"] not in existing_ids:
                target_cards.append(c)

    unique_urls = sorted({c["sourceUrl"] for c in target_cards})
    page_results: dict[str, FetchResult] = {}
    fetch_logs: list[str] = []

    def _fetch_card_url(url: str) -> FetchResult:
        return fetch_official_page(
            url,
            render_mode="playwright" if "card.ubot.com.tw" in url else "auto",
            use_playwright=args.use_playwright,
            verify_ssl=not args.insecure,
        )

    if unique_urls:
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            for res in pool.map(_fetch_card_url, unique_urls):
                page_results[res.url] = res
                if res.outcome == "ok":
                    fetch_logs.append(
                        f"- ✅ `{res.http_status}` {res.url}（{res.fetch_mode}, 擷取 {len(res.text)} 字）"
                    )
                else:
                    icon = "🚧" if res.outcome == "blocked" else "⚠️"
                    fetch_logs.append(
                        f"- {icon} `{res.http_status}` {res.url}（{res.outcome}：{res.reason}）"
                    )
                    blocked_items.append(res)

    if args.dry_run:
        lines = [
            f"# 信用卡權益與官方公告檢查報告（Dry Run — {today.isoformat()}）",
            "",
            f"- 模型設定：`{model_name}`（`--dry-run` 未呼叫 AI）",
            "",
            "## 效期提醒",
            *(exp_warnings if exp_warnings else ["- 目前無 30 天內到期卡片。"]),
            "",
            "## 活動效期提醒",
            *(camp_warnings if camp_warnings else ["- 目前無 30 天內到期活動。"]),
            "",
            "## 官網卡片來源抓取狀態",
            *(fetch_logs if fetch_logs else ["- 無待檢查卡片網址。"]),
            "",
            "## 官方公告／活動發現層",
            *(discovery_logs if discovery_logs else ["- 未啟用或無來源。"]),
        ]
        if discovery_findings:
            lines.extend(["", "### 偵測到的官方新公告／異動"])
            for f in discovery_findings:
                lines.append(f"- **{f['source']['name']}**：{f['note']}")
                for lk in f["newLinks"][:8]:
                    lines.append(f"  - [{lk['title']}]({lk['url']})")
        print("\n".join(lines))
        return 0

    # 3. Gemini AI Diff + Evidence Verification (with SHA-256 cache & rate-limit spacing)
    banks_in_order: list[str] = []
    cards_by_bank: dict[str, list[dict]] = {}
    for card in target_cards:
        bank = card["bank"]
        if bank not in cards_by_bank:
            banks_in_order.append(bank)
            cards_by_bank[bank] = []
        cards_by_bank[bank].append(card)

    changelogs: list[str] = []
    verified_diffs: list[str] = []
    unverified_alerts: list[str] = []
    updated_by_id: dict[str, dict] = {c["id"]: c for c in cards}
    bank_hashes: dict[str, str] = cache.setdefault("bank_hashes", {})
    last_ai_call_ts = 0.0
    quota_hit = False

    api_key_present = bool(os.environ.get("GEMINI_API_KEY", "").strip())

    for bank in banks_in_order:
        bank_cards = cards_by_bank[bank]
        ok_cards = [
            c
            for c in bank_cards
            if c["sourceUrl"] in page_results and page_results[c["sourceUrl"]].outcome == "ok"
        ]
        if not ok_cards:
            changelogs.append(
                f"### {bank}\n- 🚧 所有卡片官網皆未能成功抓取（遭擋或需 Playwright／本機執行），已保留原設定。"
            )
            continue

        primary_urls = {c["sourceUrl"] for c in ok_cards}
        extra_pages, extra_links = _collect_bank_extra_pages(
            bank,
            ok_cards,
            primary_urls,
            sources,
            disc_results_by_url,
            discovery_findings,
        )
        combined_pages = {**page_results, **extra_pages}

        batch_hash_payload = {
            "model": model_name,
            "cards": [
                {
                    "id": c["id"],
                    "rulesets": c.get("rulesets") or c.get("rules"),
                    "page_hash": page_results[c["sourceUrl"]].content_hash,
                }
                for c in ok_cards
            ],
            "extra_pages": [
                {"url": u, "hash": extra_pages[u].content_hash}
                for u in sorted(extra_pages)
            ],
        }
        batch_hash = compute_sha256(
            json.dumps(_canonicalize(batch_hash_payload), ensure_ascii=False, sort_keys=True)
        )
        if not args.force_ai and bank_hashes.get(bank) == batch_hash:
            changelogs.append(f"### {bank}\n- ⏭️ 內容雜湊未變動，略過 AI 呼叫（節省免費額度）。")
            continue

        if not api_key_present:
            changelogs.append(f"### {bank}\n- ℹ️ 未設定 `GEMINI_API_KEY`，略過 AI 差異比對。")
            continue

        if quota_hit:
            changelogs.append(f"### {bank}\n- ⏸️ 本次已觸及 Gemini API 配額上限，暫緩執行，待下次重試。")
            continue

        elapsed = time.monotonic() - last_ai_call_ts
        if last_ai_call_ts > 0 and elapsed < args.min_ai_interval:
            time.sleep(args.min_ai_interval - elapsed)

        try:
            last_ai_call_ts = time.monotonic()
            bank_changelog, patches = call_gemini_patch_batch(
                bank,
                ok_cards,
                page_results,
                today.isoformat(),
                model_name,
                schema,
                extra_pages=extra_pages,
                extra_links=extra_links,
            )
            changelogs.append(bank_changelog)

            # Retry incomplete add_ruleset/update_ruleset patches per card with a strict non-null schema
            ok_cards_by_id = {c["id"]: c for c in ok_cards}
            retry_notes: list[str] = []
            for idx, patch in enumerate(patches):
                cid = patch.get("card_id")
                if cid not in ok_cards_by_id or not _patch_needs_single_retry(patch):
                    continue
                if quota_hit:
                    retry_notes.append(f"- ⏸️ `{cid}` 缺漏 `proposed_ruleset`，因已觸及配額暫緩單卡重試。")
                    continue
                elapsed = time.monotonic() - last_ai_call_ts
                if last_ai_call_ts > 0 and elapsed < args.min_ai_interval:
                    time.sleep(args.min_ai_interval - elapsed)
                try:
                    last_ai_call_ts = time.monotonic()
                    retried = call_gemini_patch_single_card(
                        ok_cards_by_id[cid],
                        patch["action"],
                        str(patch.get("summary", "")).strip(),
                        page_results,
                        today.isoformat(),
                        model_name,
                        schema,
                        extra_pages=extra_pages,
                        extra_links=extra_links,
                    )
                    patches[idx] = retried
                    retry_notes.append(f"- 🔁 `{cid}` 批次漏填 `proposed_ruleset`／`changes`，已以單卡嚴格 Schema 重試成功。")
                except Exception as retry_exc:
                    if _is_quota_error(retry_exc):
                        quota_hit = True
                    retry_notes.append(f"- ⚠️ `{cid}` 單卡嚴格 Schema 重試失敗：{retry_exc}")
            if retry_notes:
                changelogs.append("\n".join(retry_notes))

            bank_updated, diff_lines, alerts, _ = apply_verified_patches(
                bank, ok_cards, patches, combined_pages, schema
            )
            for cid, card_obj in bank_updated.items():
                updated_by_id[cid] = card_obj
            verified_diffs.extend(diff_lines)
            unverified_alerts.extend(alerts)
            # Only cache hash if there were no unverified patch rejections
            if not alerts:
                bank_hashes[bank] = batch_hash
        except Exception as exc:
            if _is_quota_error(exc):
                quota_hit = True
                changelogs.append(
                    f"### {bank}\n- ⚠️ 觸及 Gemini API 配額／速率上限（模型 `{model_name}`）：{exc}\n"
                    f"  - 建議確認 Google AI Studio Rate Limits，或暫時設定 `GEMINI_MODEL=gemini-3.5-flash-lite`。"
                )
            else:
                changelogs.append(
                    f"### {bank}\n- ⚠️ AI 比對失敗（已保留原設定，下次重試）：{exc}"
                )

    new_cards = [updated_by_id[c["id"]] for c in cards]
    import jsonschema  # type: ignore

    jsonschema.Draft7Validator(
        schema, format_checker=jsonschema.FormatChecker()
    ).validate(new_cards)

    has_changes = _canonicalize(new_cards) != _canonicalize(cards)

    save_cache(cache_path, cache)

    # 4. Write reports
    report_lines = [
        f"# 信用卡權益自動比對報告（{today.isoformat()}）",
        "",
        f"- 模型：`{model_name}`",
        "",
        "## 效期提醒",
        *(exp_warnings if exp_warnings else ["- 目前無 30 天內到期卡片。"]),
        "",
        "## 活動效期提醒",
        *(camp_warnings if camp_warnings else ["- 目前無 30 天內到期活動。"]),
        "",
        "## AI 比對與原文證據核對摘要",
        *(changelogs if changelogs else ["- 本次無需呼叫 AI 比對。"]),
    ]
    if verified_diffs:
        report_lines.extend(["", "### 結構化變更與證據", *verified_diffs])
    if unverified_alerts:
        report_lines.extend(["", "### ⚠️ 未通過證據驗證（已暫緩自動寫入）", *unverified_alerts])
    if fetch_logs:
        report_lines.extend(["", "## 官網來源抓取狀態", *fetch_logs])
    report_content = "\n".join(report_lines)

    if has_changes:
        CARDS_PATH.write_text(
            json.dumps(new_cards, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        REPORT_PATH.write_text(report_content + "\n", encoding="utf-8")
        print(report_content)
        print("\n✅ 偵測到已通過證據驗證的變更，已更新 data/cards.json 與 UPDATE_REPORT.md。")
    else:
        print(report_content)
        print("\nℹ️ 本次無可自動套用的實質權益變動，維持 data/cards.json 不變（不產生空白 PR）。")

    if discovery_findings or unverified_alerts or (camp_warnings and not has_changes):
        disc_lines = [
            f"截至 `{today.isoformat()}`，官方來源發現層偵測到以下新公告／異動或待人工核對項目（僅使用官方網站，未納入第三方新聞／論壇）：",
            "",
        ]
        if discovery_findings:
            disc_lines.append("### 📢 官方網站新公告／內容異動")
            for f in discovery_findings:
                src = f["source"]
                disc_lines.append(f"- **{src['name']}**（[來源頁面]({src['url']})）：{f['note']}")
                for lk in f["newLinks"][:10]:
                    disc_lines.append(f"  - [{lk['title']}]({lk['url']})")
            disc_lines.append("")
        if unverified_alerts:
            disc_lines.extend(
                [
                    "### ⚠️ AI 提案未通過原文驗證（需人工核對）",
                    *unverified_alerts,
                    "",
                ]
            )
        if camp_warnings:
            disc_lines.extend(
                [
                    "### ⏳ 即將結束或已結束活動（`campaigns.json`）",
                    *camp_warnings,
                    "",
                ]
            )
        DISCOVERY_REPORT_PATH.write_text("\n".join(disc_lines) + "\n", encoding="utf-8")

    # Deduplicate blocked items by URL
    unique_blocked: dict[str, FetchResult] = {}
    for b in blocked_items:
        unique_blocked.setdefault(b.url, b)
    if unique_blocked:
        blocked_lines = [
            f"以下官方來源於 `{today.isoformat()}` 在目前執行環境無法完整抓取（絕不嘗試繞過反爬蟲／WAF 防護）：",
            "",
        ]
        for url, b in sorted(unique_blocked.items()):
            blocked_lines.append(f"- 🚧 `{b.outcome}` [{url}]({url}) — {b.reason}")
        blocked_lines.extend(
            [
                "",
                "### 建議處理方式",
                "1. 若僅因 GitHub Actions 機房 IP 被擋或為 SPA，可於台灣本機執行：",
                "   ```powershell",
                "   powershell -ExecutionPolicy Bypass -File .\\scripts\\run_local_update.ps1 -Banks \"聯邦銀行\"",
                "   ```",
                "2. 若該網站受 Radware / WAF / CAPTCHA 防護（如 icash Pay），請直接以瀏覽器手動查閱公告。",
            ]
        )
        BLOCKED_REPORT_PATH.write_text("\n".join(blocked_lines) + "\n", encoding="utf-8")

    overdue_cards = find_overdue_cards(new_cards, today, args.overdue_alert_days)
    if overdue_cards:
        overdue_lines = [
            f"以下卡片目前適用期別的 `validUntil` 已過期超過 {args.overdue_alert_days} 天且尚未完成更新（截至 `{today.isoformat()}`）：",
            "",
        ]
        for card, vu, days in overdue_cards:
            overdue_lines.append(
                f"- ⚠️ **{card['bank']} {card['name']}** (`{card['id']}`)：原效期 `{vu}`（已逾期 {days} 天） — [官網來源]({card['sourceUrl']})"
            )
        overdue_lines.extend(
            [
                "",
                "### 建議檢查項目",
                "1. 確認銀行是否已更換權益頁面網址或改為 PDF 公告。",
                "2. 若雲端機房 IP 遭封鎖，請於台灣本機執行 `powershell -ExecutionPolicy Bypass -File .\\scripts\\run_local_update.ps1 -Banks \"聯邦銀行\"`。",
                "3. 新增新一期 `rulesets` 至 `data/cards.json` 並合併後，可手動關閉此 Issue。",
            ]
        )
        OVERDUE_REPORT_PATH.write_text("\n".join(overdue_lines) + "\n", encoding="utf-8")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
