"""Semi-automated credit card rules updater using official URLs and Gemini API.

Usage:
  python scripts/update_cards.py --dry-run   # Fetch URLs & check validUntil without calling Gemini
  python scripts/update_cards.py             # Fetch, compare via Gemini API, validate, and write report
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CARDS_PATH = ROOT / "data" / "cards.json"
CAMPAIGNS_PATH = ROOT / "data" / "campaigns.json"
SCHEMA_PATH = ROOT / "data" / "schemas" / "cards.schema.json"
REPORT_PATH = ROOT / "UPDATE_REPORT.md"
OVERDUE_REPORT_PATH = ROOT / "OVERDUE_REPORT.md"
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
    )
}
IMMUTABLE_CARD_FIELDS = ("id", "bank", "name", "tier", "network", "sourceUrl")
TAIPEI_TZ = dt.timezone(dt.timedelta(hours=8))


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


def fetch_page_text(
    url: str, max_chars: int = 30000, verify_ssl: bool = True
) -> tuple[int, str]:
    """Fetch URL and extract readable text using verified TLS and retries."""
    with _build_session() as session:
        resp = session.get(url, timeout=25, verify=verify_ssl)
        resp.encoding = resp.apparent_encoding or "utf-8"
        status = resp.status_code
        raw = resp.text

    try:
        from bs4 import BeautifulSoup  # type: ignore

        soup = BeautifulSoup(raw, "html.parser")
        for tag in soup(["script", "style", "noscript", "svg"]):
            tag.decompose()
        text = soup.get_text(separator="\n")
    except ImportError:
        text = re.sub(r"<[^>]+>", "\n", raw)

    lines = [line.strip() for line in text.splitlines() if line.strip()]
    cleaned = "\n".join(lines)
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars].rsplit("\n", 1)[0]
    return status, cleaned


def canonicalize(obj):
    """Normalize JSON structures so pure formatting or null-key diffs are ignored."""
    if isinstance(obj, dict):
        return {
            k: canonicalize(v)
            for k, v in sorted(obj.items())
            if v is not None
        }
    if isinstance(obj, list):
        return [canonicalize(item) for item in obj]
    return obj


def check_expiring_cards(cards: list[dict], today: dt.date) -> list[str]:
    """Return warnings for cards whose validUntil is expired or within 30 days."""
    warnings: list[str] = []
    for card in cards:
        try:
            exp = dt.date.fromisoformat(card["validUntil"])
        except ValueError:
            warnings.append(
                f"- `{card['id']}` ({card['name']}): `validUntil` 格式異常 (`{card['validUntil']}`)"
            )
            continue
        days_left = (exp - today).days
        if days_left < 0:
            warnings.append(
                f"- ⚠️ `{card['id']}` ({card['bank']} {card['name']}): 已於 `{card['validUntil']}` 到期（逾期 {-days_left} 天）"
            )
        elif days_left <= 30:
            warnings.append(
                f"- ⏳ `{card['id']}` ({card['bank']} {card['name']}): 將於 `{card['validUntil']}` 到期（剩 {days_left} 天）"
            )
    return warnings


def check_expiring_campaigns(campaigns: list[dict], today: dt.date) -> list[str]:
    """Return warnings for campaigns whose spendPeriod.end is expired or within 30 days."""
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
    """Return True if the card is expired or expires within due_days."""
    try:
        exp = dt.date.fromisoformat(card["validUntil"])
    except ValueError:
        return True
    return (exp - today).days <= due_days


def find_overdue_cards(
    cards: list[dict], today: dt.date, alert_days: int = 5
) -> list[tuple[dict, int]]:
    """Return cards that have been expired for more than alert_days."""
    overdue: list[tuple[dict, int]] = []
    for card in cards:
        try:
            exp = dt.date.fromisoformat(card["validUntil"])
        except ValueError:
            continue
        overdue_days = (today - exp).days
        if overdue_days > alert_days:
            overdue.append((card, overdue_days))
    return overdue


def _strip_code_fence(text: str) -> str:
    stripped = text.strip()
    if stripped.startswith("```"):
        stripped = re.sub(r"^```(?:json)?\s*", "", stripped)
        stripped = re.sub(r"\s*```$", "", stripped)
    return stripped


def call_gemini_compare_batch(
    bank: str,
    bank_cards: list[dict],
    page_texts: dict[str, str],
    schema: dict,
    today_str: str,
) -> tuple[str, list[dict]]:
    """Compare one bank's cards against their fetched official pages via Gemini API."""
    from google import genai  # type: ignore
    from google.genai import types  # type: ignore

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY environment variable is not set.")

    client = genai.Client(api_key=api_key)
    bank_pages = {
        c["sourceUrl"]: page_texts.get(c["sourceUrl"], "")
        for c in bank_cards
    }

    prompt = f"""你是台灣信用卡權益查核助理。今天日期為 {today_str}。
目前負責查核銀行：【{bank}】（共 {len(bank_cards)} 張卡）。
請比對「現有卡片 JSON」與「最新抓取的銀行官網文字」，檢查各張卡片的回饋率、每月上限、低消門檻、排除項目、白名單店家與效期（validUntil）是否有異動。

重要規則：
1. **嚴格排除任何「新戶」專屬優惠或首刷禮**，只保留既有卡友適用的常駐權益。
2. **嚴格排除 Apple Pay / iOS 限定規則，以及電子票證自動加值規則（悠遊卡／一卡通／icash2.0 自動加值）**（使用者為 Android 手機且不使用信用卡電子票證自動加值，僅保留實體卡、線上刷卡、LINE Pay、Pi 拍錢包、街口支付、icash Pay、悠遊付、Google Pay、Samsung Pay）。
3. **特別核對白名單店家（`merchants` 與 `excludedMerchants`）的增減**：若官網新增或移出店家，請同步更新 `merchants` 並在 changelog 明確列出增減項目；勿將「有指定白名單的網購／通路」與「不限店家的海外／行動支付」混寫在同一條規則中。
4. 保留原本每張卡的 `id`、`bank`、`name`、`tier`、`network`、`sourceUrl`，不可新增或刪除卡片。
5. 若某張卡官網為 SPA 動態載入或未能抓到完整條款，請保持該卡現有規則不變，並在 changelog 標註「需人工複查」。
6. **官網尚未更新防呆**：若官網頁面上的權益適用期間仍停留在該卡現有的 `validUntil`（或更早），或頁面僅顯示「新年度權益籌備中／即將公告」等尚未正式上架新權益的文字，請**務必保持該卡現有 JSON（包含 `validUntil` 與所有 `rules`）完全不變**，並在 changelog 標註「官網尚未更新，待下次重試」。
7. 輸出的 `cards` 陣列必須完全符合以下 JSON Schema：
{json.dumps(schema, ensure_ascii=False)}

請回傳一個 JSON 物件，包含兩個欄位：
- `changelog`: 字串，Markdown 格式的變更摘要（條列該銀行各卡是否有調整或需人工複查）。
- `cards`: 完整的 {len(bank_cards)} 張卡片 JSON 陣列（順序需與輸入一致）。

現有卡片 JSON：
{json.dumps(bank_cards, ensure_ascii=False, indent=2)}

最新官網文字內容（依 sourceUrl 分組）：
{json.dumps(bank_pages, ensure_ascii=False)}
"""

    model_name = os.environ.get("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL
    response = client.models.generate_content(
        model=model_name,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0.1,
        ),
    )
    parsed = json.loads(_strip_code_fence(response.text or ""))
    updated = parsed.get("cards")
    changelog = parsed.get("changelog", f"### {bank}\n- 無變更摘要")

    if not isinstance(updated, list) or len(updated) != len(bank_cards):
        raise RuntimeError(f"Gemini returned invalid cards list for {bank}.")

    orig_by_id = {c["id"]: c for c in bank_cards}
    seen_ids: set[str] = set()
    merged: list[dict] = []
    for item in updated:
        cid = item.get("id")
        if cid not in orig_by_id:
            raise RuntimeError(f"Gemini returned unexpected card id '{cid}' for {bank}.")
        if cid in seen_ids:
            raise RuntimeError(f"Gemini returned duplicate card id '{cid}' for {bank}.")
        seen_ids.add(cid)
        orig = orig_by_id[cid]
        for field in IMMUTABLE_CARD_FIELDS:
            item[field] = orig[field]
        merged.append(item)

    return changelog, merged


def main() -> int:
    parser = argparse.ArgumentParser(description="Semi-automated cards.json updater")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Fetch URLs and check expiration without calling Gemini API",
    )
    parser.add_argument(
        "--insecure",
        action="store_true",
        help="Skip TLS certificate verification when fetching official pages",
    )
    parser.add_argument(
        "--only-due",
        action="store_true",
        help="Only check cards expiring within --due-days or already expired",
    )
    parser.add_argument(
        "--due-days",
        type=int,
        default=14,
        help="Days before validUntil to start checking when --only-due is set (default: 14)",
    )
    parser.add_argument(
        "--overdue-alert-days",
        type=int,
        default=5,
        help="Days past validUntil before emitting OVERDUE_REPORT.md (default: 5)",
    )
    args = parser.parse_args()

    cards = json.loads(CARDS_PATH.read_text(encoding="utf-8"))
    campaigns = (
        json.loads(CAMPAIGNS_PATH.read_text(encoding="utf-8"))
        if CAMPAIGNS_PATH.exists()
        else []
    )
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    today = dt.datetime.now(TAIPEI_TZ).date()

    exp_warnings = check_expiring_cards(cards, today)
    camp_warnings = check_expiring_campaigns(campaigns, today)
    target_cards = (
        [c for c in cards if is_card_due(c, today, args.due_days)]
        if args.only_due
        else cards
    )

    if not target_cards:
        lines = [
            f"# 信用卡權益檢查（{today.isoformat()}）",
            "",
            f"- ℹ️ 目前無 {args.due_days} 天內到期或已過期的卡片，略過本次官網抓取與 AI 比對。",
        ]
        if camp_warnings:
            lines.extend(["", "## 活動效期提醒（30 天內到期／已結束）", *camp_warnings])
        print("\n".join(lines))
        return 0

    unique_urls = sorted({c["sourceUrl"] for c in target_cards})
    page_texts: dict[str, str] = {}
    fetch_logs: list[str] = []

    def _fetch(url: str):
        try:
            status, text = fetch_page_text(url, verify_ssl=not args.insecure)
            if len(text) < 200:
                return (
                    url,
                    text,
                    f"- ⚠️ `{status}` {url}（僅擷取 {len(text)} 字，疑似動態載入或遭擋）",
                )
            return url, text, f"- ✅ `{status}` {url}（擷取 {len(text)} 字）"
        except Exception as exc:
            return url, f"[FETCH_ERROR: {exc}]", f"- ❌ {url}（失敗：{exc}）"

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for url, text, log_line in pool.map(_fetch, unique_urls):
            page_texts[url] = text
            fetch_logs.append(log_line)

    if args.dry_run:
        report_lines = [
            f"# 信用卡權益檢查報告（Dry Run — {today.isoformat()}）",
            "",
            "## 效期提醒",
            *(exp_warnings if exp_warnings else ["- 目前無 30 天內到期卡片。"]),
            "",
            "## 活動效期提醒",
            *(camp_warnings if camp_warnings else ["- 目前無 30 天內到期活動。"]),
            "",
            "## 官網來源抓取狀態",
            *fetch_logs,
        ]
        print("\n".join(report_lines))
        return 0

    banks_in_order: list[str] = []
    cards_by_bank: dict[str, list[dict]] = {}
    for card in target_cards:
        bank = card["bank"]
        if bank not in cards_by_bank:
            banks_in_order.append(bank)
            cards_by_bank[bank] = []
        cards_by_bank[bank].append(card)

    changelogs: list[str] = []
    updated_by_id: dict[str, dict] = {c["id"]: c for c in cards}
    failed_banks: list[str] = []

    for bank in banks_in_order:
        try:
            bank_changelog, bank_updated = call_gemini_compare_batch(
                bank, cards_by_bank[bank], page_texts, schema, today.isoformat()
            )
            changelogs.append(bank_changelog)
            for item in bank_updated:
                updated_by_id[item["id"]] = item
        except Exception as exc:
            failed_banks.append(bank)
            changelogs.append(
                f"### {bank}\n- ⚠️ AI 比對失敗（已保留原設定，請人工複查）：{exc}"
            )
            for orig in cards_by_bank[bank]:
                updated_by_id[orig["id"]] = orig

    if len(failed_banks) == len(banks_in_order):
        print("\n❌ 所有銀行皆比對失敗：\n" + "\n\n".join(changelogs), file=sys.stderr)
        return 1

    new_cards = [updated_by_id[c["id"]] for c in cards]

    import jsonschema  # type: ignore

    jsonschema.Draft7Validator(
        schema, format_checker=jsonschema.FormatChecker()
    ).validate(new_cards)

    has_changes = canonicalize(new_cards) != canonicalize(cards)

    report_content = "\n".join(
        [
            f"# 信用卡權益自動比對報告（{today.isoformat()}）",
            "",
            "## 效期提醒",
            *(exp_warnings if exp_warnings else ["- 目前無 30 天內到期卡片。"]),
            "",
            "## 活動效期提醒",
            *(camp_warnings if camp_warnings else ["- 目前無 30 天內到期活動。"]),
            "",
            "## AI 比對變更摘要",
            "\n\n".join(changelogs),
            "",
            "## 官網來源抓取狀態",
            *fetch_logs,
        ]
    )

    if has_changes:
        CARDS_PATH.write_text(
            json.dumps(new_cards, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        REPORT_PATH.write_text(report_content + "\n", encoding="utf-8")
        print(report_content)
        print("\n✅ 偵測到實質變更，已更新 data/cards.json 與 UPDATE_REPORT.md。")
    else:
        print(report_content)
        print("\nℹ️ 本次比對無實質權益變動，維持原 data/cards.json 不變（不產生空白 PR）。")

    overdue_cards = find_overdue_cards(new_cards, today, args.overdue_alert_days)
    if overdue_cards:
        overdue_lines = [
            f"以下卡片的 `validUntil` 已過期超過 {args.overdue_alert_days} 天且尚未完成更新（截至 `{today.isoformat()}`）：",
            "",
        ]
        for card, days in overdue_cards:
            overdue_lines.append(
                f"- ⚠️ **{card['bank']} {card['name']}** (`{card['id']}`)：原效期 `{card['validUntil']}`（已逾期 {days} 天） — [官網來源]({card['sourceUrl']})"
            )
        overdue_lines.extend(
            [
                "",
                "### 建議檢查項目",
                "1. 確認銀行是否已更換權益頁面網址（`sourceUrl`）或改為 PDF／動態載入。",
                "2. 若 GitHub Actions 機房 IP 遭銀行封鎖，請於台灣本機執行 `python scripts/update_cards.py --only-due`。",
                "3. 更新 `data/cards.json` 並合併後，可手動關閉此 Issue。",
            ]
        )
        OVERDUE_REPORT_PATH.write_text("\n".join(overdue_lines) + "\n", encoding="utf-8")
        print(f"\n⚠️ 偵測到 {len(overdue_cards)} 張卡片逾期超過 {args.overdue_alert_days} 天，已寫入 OVERDUE_REPORT.md。")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
