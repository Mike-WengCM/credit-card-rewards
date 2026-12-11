"""Semi-automated credit card rules updater using official URLs and Gemini API.

Usage:
  python scripts/update_cards.py --dry-run   # Fetch URLs & check validUntil without calling Gemini
  python scripts/update_cards.py             # Fetch, compare via Gemini API, validate, and write report
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import ssl
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CARDS_PATH = ROOT / "data" / "cards.json"
SCHEMA_PATH = ROOT / "data" / "schemas" / "cards.schema.json"
REPORT_PATH = ROOT / "UPDATE_REPORT.md"


def fetch_page_text(url: str, max_chars: int = 12000) -> tuple[int, str]:
    """Fetch URL and extract readable text."""
    ctx = ssl._create_unverified_context()
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
            )
        },
    )
    with urllib.request.urlopen(req, timeout=20, context=ctx) as resp:
        status = getattr(resp, "status", 200)
        raw = resp.read().decode("utf-8", errors="replace")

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
    return status, cleaned[:max_chars]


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
            warnings.append(f"- `{card['id']}` ({card['name']}): `validUntil` 格式異常 (`{card['validUntil']}`)")
            continue
        days_left = (exp - today).days
        if days_left < 0:
            warnings.append(f"- ⚠️ `{card['id']}` ({card['bank']} {card['name']}): 已於 `{card['validUntil']}` 到期")
        elif days_left <= 30:
            warnings.append(f"- ⏳ `{card['id']}` ({card['bank']} {card['name']}): 將於 `{card['validUntil']}` 到期（剩 {days_left} 天）")
    return warnings


def call_gemini_compare(cards: list[dict], page_texts: dict[str, str], schema: dict) -> dict:
    """Use Gemini API to compare existing cards.json against fetched official pages."""
    from google import genai  # type: ignore
    from google.genai import types  # type: ignore

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY environment variable is not set.")

    client = genai.Client(api_key=api_key)
    today_str = dt.date.today().isoformat()

    prompt = f"""你是台灣信用卡權益查核助理。今天日期為 {today_str}。
請比對「現有 cards.json」與「最新抓取的銀行官網文字」，檢查各張卡片的回饋率、每月上限、低消門檻、排除項目、白名單店家與效期（validUntil）是否有異動。

重要規則：
1. **嚴格排除任何「新戶」專屬優惠或首刷禮**，只保留既有卡友適用的常駐權益。
2. **嚴格排除 Apple Pay / iOS 限定規則**（使用者為 Android 手機，僅支援實體卡、線上刷卡、LINE Pay、Pi 拍錢包、街口支付、icash Pay、悠遊付、Google Pay、Samsung Pay）。
3. **特別核對白名單店家（`merchants` 與 `excludedMerchants`）的增減**：例如聯邦幸福 M 卡五大場景、聯邦 LINE Bank 卡網購／影音／遊戲、聯邦綠卡綠色通路、中信 uniopen 統一集團通路、中信 ALL ME 卡指定通路，若官網新增或移出店家（如高鐵是否列入交通白名單），請同步更新 `merchants` 並在 changelog 明確列出增減項目；同時勿將「有指定白名單的網購／通路」與「不限店家的海外／行動支付」混寫在同一條規則中。
4. 保留原本每張卡的 `id`、`bank`、`name`、`tier`、`network`、`sourceUrl`，不可刪除卡片。
5. 若某張卡官網為 SPA 動態載入或未能抓到完整條款，請保持該卡現有規則不變，並在 changelog 標註「需人工複查」。
6. 輸出的 `cards` 陣列必須完全符合以下 JSON Schema：
{json.dumps(schema, ensure_ascii=False)}

請回傳一個 JSON 物件，包含兩個欄位：
- `changelog`: 字串，Markdown 格式的變更摘要（列出哪些卡片有調整、哪些未變動、哪些需人工複查）。
- `cards`: 完整的 11 張卡片 JSON 陣列。

現有 cards.json：
{json.dumps(cards, ensure_ascii=False, indent=2)}

最新官網文字內容（依 sourceUrl 分組）：
{json.dumps(page_texts, ensure_ascii=False)}
"""

    response = client.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0.1,
        ),
    )
    raw_text = (response.text or "").strip()
    if raw_text.startswith("```"):
        raw_text = re.sub(r"^```(?:json)?\s*", "", raw_text)
        raw_text = re.sub(r"\s*```$", "", raw_text)
    return json.loads(raw_text)


def main() -> int:
    parser = argparse.ArgumentParser(description="Semi-automated cards.json updater")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Fetch URLs and check expiration without calling Gemini API",
    )
    args = parser.parse_args()

    cards = json.loads(CARDS_PATH.read_text(encoding="utf-8"))
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    today = dt.date.today()

    exp_warnings = check_expiring_cards(cards, today)
    unique_urls = sorted({c["sourceUrl"] for c in cards})
    page_texts: dict[str, str] = {}
    fetch_logs: list[str] = []

    for url in unique_urls:
        try:
            status, text = fetch_page_text(url)
            page_texts[url] = text
            fetch_logs.append(f"- ✅ `{status}` {url}（擷取 {len(text)} 字）")
        except Exception as exc:
            page_texts[url] = f"[FETCH_ERROR: {exc}]"
            fetch_logs.append(f"- ❌ {url}（失敗：{exc}）")

    if args.dry_run:
        report_lines = [
            f"# 信用卡權益檢查報告（Dry Run — {today.isoformat()}）",
            "",
            "## 效期提醒",
            *(exp_warnings if exp_warnings else ["- 目前無 30 天內到期卡片。"]),
            "",
            "## 官網來源抓取狀態",
            *fetch_logs,
        ]
        report = "\n".join(report_lines)
        print(report)
        return 0

    result = call_gemini_compare(cards, page_texts, schema)
    new_cards = result.get("cards")
    changelog = result.get("changelog", "無變更摘要")

    if not isinstance(new_cards, list) or len(new_cards) != len(cards):
        print("Error: Gemini returned invalid cards list.", file=sys.stderr)
        return 1

    try:
        import jsonschema  # type: ignore

        jsonschema.Draft7Validator(schema).validate(new_cards)
    except ImportError:
        pass

    has_changes = canonicalize(new_cards) != canonicalize(cards)

    report_content = "\n".join(
        [
            f"# 信用卡權益自動比對報告（{today.isoformat()}）",
            "",
            "## 效期提醒",
            *(exp_warnings if exp_warnings else ["- 目前無 30 天內到期卡片。"]),
            "",
            "## AI 比對變更摘要",
            changelog,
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
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
