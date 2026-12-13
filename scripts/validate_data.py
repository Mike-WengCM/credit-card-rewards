"""Validate data/cards.json, data/merchants.json, data/campaigns.json, and data/brandGroups.json."""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SCHEMA_DIR = DATA_DIR / "schemas"

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
    )
}


def load_json(path: Path):
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def validate_with_jsonschema(data, schema, name: str) -> list[str]:
    try:
        import jsonschema  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "Missing required dependency 'jsonschema'. Run: pip install -r scripts/requirements.txt"
        ) from exc

    validator = jsonschema.Draft7Validator(
        schema, format_checker=jsonschema.FormatChecker()
    )
    errors = []
    for err in sorted(validator.iter_errors(data), key=lambda e: list(e.path)):
        loc = ".".join(str(p) for p in err.path) or "<root>"
        errors.append(f"[{name}] {loc}: {err.message}")
    return errors


def _check_single_link(url: str, verify_ssl: bool) -> str | None:
    import requests  # type: ignore

    try:
        resp = requests.get(
            url,
            headers=DEFAULT_HEADERS,
            timeout=15,
            verify=verify_ssl,
            allow_redirects=True,
        )
        if "SiteError" in resp.url or resp.status_code >= 400:
            return f"[link] {url} -> {resp.status_code} ({resp.url})"
        return None
    except Exception as exc:
        return f"[link] {url} -> {exc}"


def check_links(
    cards: list[dict], campaigns: list[dict], verify_ssl: bool = True
) -> list[str]:
    urls: set[str] = set()
    for c in cards:
        if c.get("sourceUrl"):
            urls.add(c["sourceUrl"])
    for camp in campaigns:
        reg = camp.get("registration", {})
        for key in ("url", "infoUrl"):
            if reg.get(key):
                urls.add(reg[key])

    failures: list[str] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        results = pool.map(lambda u: _check_single_link(u, verify_ssl), sorted(urls))
        for err in results:
            if err:
                failures.append(err)
    return failures


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate credit card rewards data.")
    parser.add_argument(
        "--check-links",
        action="store_true",
        help="Also verify HTTP accessibility of all sourceUrl and campaign URLs",
    )
    parser.add_argument(
        "--insecure",
        action="store_true",
        help="Skip TLS certificate verification when checking links (not recommended)",
    )
    args = parser.parse_args()

    cards = load_json(DATA_DIR / "cards.json")
    merchants = load_json(DATA_DIR / "merchants.json")
    campaigns = load_json(DATA_DIR / "campaigns.json")
    brand_groups = load_json(DATA_DIR / "brandGroups.json")

    cards_schema = load_json(SCHEMA_DIR / "cards.schema.json")
    merchants_schema = load_json(SCHEMA_DIR / "merchants.schema.json")
    campaigns_schema = load_json(SCHEMA_DIR / "campaigns.schema.json")
    brand_groups_schema = load_json(SCHEMA_DIR / "brandGroups.schema.json")

    errors: list[str] = []
    try:
        errors.extend(validate_with_jsonschema(cards, cards_schema, "cards.json"))
        errors.extend(
            validate_with_jsonschema(merchants, merchants_schema, "merchants.json")
        )
        errors.extend(
            validate_with_jsonschema(campaigns, campaigns_schema, "campaigns.json")
        )
        errors.extend(
            validate_with_jsonschema(
                brand_groups, brand_groups_schema, "brandGroups.json"
            )
        )
    except RuntimeError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    if not cards:
        errors.append("[cards.json] Cards list must not be empty")

    card_ids = {c["id"] for c in cards}
    if len(card_ids) != len(cards):
        errors.append("[cards.json] Duplicate card id detected")

    for card in cards:
        rule_names = [r["name"] for r in card.get("rules", [])]
        if len(set(rule_names)) != len(rule_names):
            errors.append(
                f"[cards.json] Card '{card['id']}' has duplicate rule names"
            )

    campaign_ids = {c["id"] for c in campaigns}
    if len(campaign_ids) != len(campaigns):
        errors.append("[campaigns.json] Duplicate campaign id detected")

    for camp in campaigns:
        period = camp.get("spendPeriod", {})
        if period.get("start", "") > period.get("end", ""):
            errors.append(
                f"[campaigns.json] Campaign '{camp['id']}' has spendPeriod.start > spendPeriod.end"
            )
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
        errors.extend(check_links(cards, campaigns, verify_ssl=not args.insecure))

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
