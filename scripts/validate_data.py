"""Validate data/cards.json, data/merchants.json, and data/campaigns.json."""

from __future__ import annotations

import argparse
import json
import ssl
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SCHEMA_DIR = DATA_DIR / "schemas"


def load_json(path: Path):
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def validate_with_jsonschema(data, schema, name: str) -> list[str]:
    try:
        import jsonschema  # type: ignore
    except ImportError:
        return []

    validator = jsonschema.Draft7Validator(schema)
    errors = []
    for err in sorted(validator.iter_errors(data), key=lambda e: list(e.path)):
        loc = ".".join(str(p) for p in err.path) or "<root>"
        errors.append(f"[{name}] {loc}: {err.message}")
    return errors


def check_links(cards: list[dict], campaigns: list[dict]) -> list[str]:
    urls: set[str] = set()
    for c in cards:
        if c.get("sourceUrl"):
            urls.add(c["sourceUrl"])
    for camp in campaigns:
        reg = camp.get("registration", {})
        for key in ("url", "infoUrl"):
            if reg.get(key):
                urls.add(reg[key])

    ctx = ssl._create_unverified_context()
    failures: list[str] = []
    for url in sorted(urls):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": (
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
                    )
                },
            )
            with urllib.request.urlopen(req, timeout=15, context=ctx) as resp:
                final_url = resp.geturl()
                status = getattr(resp, "status", 200)
                if "SiteError" in final_url or status >= 400:
                    failures.append(f"[link] {url} -> {status} ({final_url})")
        except Exception as exc:
            failures.append(f"[link] {url} -> {exc}")
    return failures


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate credit card rewards data.")
    parser.add_argument(
        "--check-links",
        action="store_true",
        help="Also verify HTTP accessibility of all sourceUrl and campaign URLs",
    )
    args = parser.parse_args()

    cards = load_json(DATA_DIR / "cards.json")
    merchants = load_json(DATA_DIR / "merchants.json")
    campaigns = load_json(DATA_DIR / "campaigns.json")
    brand_groups = load_json(DATA_DIR / "brandGroups.json")

    cards_schema = load_json(SCHEMA_DIR / "cards.schema.json")
    merchants_schema = load_json(SCHEMA_DIR / "merchants.schema.json")
    campaigns_schema = load_json(SCHEMA_DIR / "campaigns.schema.json")

    errors: list[str] = []
    errors.extend(validate_with_jsonschema(cards, cards_schema, "cards.json"))
    errors.extend(validate_with_jsonschema(merchants, merchants_schema, "merchants.json"))
    errors.extend(validate_with_jsonschema(campaigns, campaigns_schema, "campaigns.json"))

    card_ids = {c["id"] for c in cards}
    if len(card_ids) != len(cards):
        errors.append("[cards.json] Duplicate card id detected")

    if len(cards) != 11:
        errors.append(f"[cards.json] Expected 11 cards, found {len(cards)}")

    campaign_ids = {c["id"] for c in campaigns}
    if len(campaign_ids) != len(campaigns):
        errors.append("[campaigns.json] Duplicate campaign id detected")

    for camp in campaigns:
        for cid in camp.get("applicableCardIds", []):
            if cid not in card_ids:
                errors.append(
                    f"[campaigns.json] Campaign '{camp['id']}' references unknown cardId '{cid}'"
                )

    merchant_names = {m["name"] for m in merchants}
    if len(merchant_names) != len(merchants):
        errors.append("[merchants.json] Duplicate merchant name detected")

    group_names = {g["groupName"] for g in brand_groups}
    if len(group_names) != len(brand_groups):
        errors.append("[brandGroups.json] Duplicate groupName detected")

    if args.check_links:
        errors.extend(check_links(cards, campaigns))

    if errors:
        print("Validation failed:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(
        f"Validation passed: {len(cards)} cards, {len(merchants)} merchants, "
        f"{len(campaigns)} campaigns, {len(brand_groups)} brand groups."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
