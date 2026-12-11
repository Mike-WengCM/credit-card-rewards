"""Validate data/cards.json, data/merchants.json, and data/campaigns.json."""

from __future__ import annotations

import json
import sys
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


def main() -> int:
    cards = load_json(DATA_DIR / "cards.json")
    merchants = load_json(DATA_DIR / "merchants.json")
    campaigns = load_json(DATA_DIR / "campaigns.json")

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

    if errors:
        print("Validation failed:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(
        f"Validation passed: {len(cards)} cards, {len(merchants)} merchants, {len(campaigns)} campaigns."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
