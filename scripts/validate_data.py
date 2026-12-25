"""Validate data/cards.json, data/merchants.json, data/campaigns.json, data/brandGroups.json, and data/sources.json."""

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
    cards: list[dict],
    campaigns: list[dict],
    sources: list[dict] | None = None,
    verify_ssl: bool = True,
) -> list[str]:
    urls: set[str] = set()
    for c in cards:
        if c.get("sourceUrl"):
            urls.add(c["sourceUrl"])
        for rs in c.get("rulesets", []):
            if rs.get("sourceUrl"):
                urls.add(rs["sourceUrl"])
    for camp in campaigns:
        reg = camp.get("registration", {})
        for key in ("url", "infoUrl"):
            if reg.get(key):
                urls.add(reg[key])
    for src in sources or []:
        if src.get("enabled") and src.get("url"):
            urls.add(src["url"])

    failures: list[str] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        results = pool.map(lambda u: _check_single_link(u, verify_ssl), sorted(urls))
        for err in results:
            if err:
                failures.append(err)
    return failures


def validate_cards_semantics(cards: list[dict]) -> list[str]:
    errors: list[str] = []
    if not cards:
        errors.append("[cards.json] Cards list must not be empty")
        return errors

    card_ids = {c["id"] for c in cards}
    if len(card_ids) != len(cards):
        errors.append("[cards.json] Duplicate card id detected")

    for card in cards:
        cid = card["id"]
        rulesets = card.get("rulesets")
        if rulesets:
            sorted_rs = sorted(
                rulesets,
                key=lambda r: (r.get("validFrom", ""), r.get("validUntil", "")),
            )
            max_until = ""
            for idx, rs in enumerate(sorted_rs):
                vf = rs.get("validFrom", "")
                vu = rs.get("validUntil", "")
                if vf > vu:
                    errors.append(
                        f"[cards.json] Card '{cid}' ruleset #{idx} has validFrom ({vf}) > validUntil ({vu})"
                    )
                if vu > max_until:
                    max_until = vu
                rule_names = [r["name"] for r in rs.get("rules", [])]
                if len(set(rule_names)) != len(rule_names):
                    errors.append(
                        f"[cards.json] Card '{cid}' ruleset ({vf}..{vu}) has duplicate rule names"
                    )
                if idx > 0:
                    prev_vu = sorted_rs[idx - 1].get("validUntil", "")
                    if vf <= prev_vu:
                        errors.append(
                            f"[cards.json] Card '{cid}' has overlapping rulesets: "
                            f"prev validUntil ({prev_vu}) >= next validFrom ({vf})"
                        )
            if max_until and card.get("validUntil") != max_until:
                errors.append(
                    f"[cards.json] Card '{cid}' top-level validUntil ({card.get('validUntil')}) "
                    f"must equal max ruleset validUntil ({max_until})"
                )
        else:
            rule_names = [r["name"] for r in card.get("rules", [])]
            if len(set(rule_names)) != len(rule_names):
                errors.append(
                    f"[cards.json] Card '{cid}' has duplicate rule names"
                )
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate credit card rewards data.")
    parser.add_argument(
        "--check-links",
        action="store_true",
        help="Also verify HTTP accessibility of all sourceUrl, campaign, and official source URLs",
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
    sources_path = DATA_DIR / "sources.json"
    sources = load_json(sources_path) if sources_path.exists() else []

    cards_schema = load_json(SCHEMA_DIR / "cards.schema.json")
    merchants_schema = load_json(SCHEMA_DIR / "merchants.schema.json")
    campaigns_schema = load_json(SCHEMA_DIR / "campaigns.schema.json")
    brand_groups_schema = load_json(SCHEMA_DIR / "brandGroups.schema.json")
    sources_schema_path = SCHEMA_DIR / "sources.schema.json"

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
        if sources_path.exists() and sources_schema_path.exists():
            errors.extend(
                validate_with_jsonschema(
                    sources, load_json(sources_schema_path), "sources.json"
                )
            )
    except RuntimeError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    errors.extend(validate_cards_semantics(cards))
    card_ids = {c["id"] for c in cards}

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

    source_ids = {s["id"] for s in sources}
    if len(source_ids) != len(sources):
        errors.append("[sources.json] Duplicate source id detected")
    for src in sources:
        for cid in src.get("relatedCardIds", []):
            if cid not in card_ids:
                errors.append(
                    f"[sources.json] Source '{src['id']}' references unknown cardId '{cid}'"
                )
        for camp_id in src.get("relatedCampaignIds", []):
            if camp_id not in campaign_ids:
                errors.append(
                    f"[sources.json] Source '{src['id']}' references unknown campaignId '{camp_id}'"
                )

    merchant_names = {m["name"] for m in merchants}
    if len(merchant_names) != len(merchants):
        errors.append("[merchants.json] Duplicate merchant name detected")

    group_names = {g["groupName"] for g in brand_groups}
    if len(group_names) != len(brand_groups):
        errors.append("[brandGroups.json] Duplicate groupName detected")

    if args.check_links:
        errors.extend(
            check_links(cards, campaigns, sources, verify_ssl=not args.insecure)
        )

    if errors:
        print("Validation failed:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    total_rulesets = sum(len(c.get("rulesets", [])) for c in cards)
    print(
        f"Validation passed: {len(cards)} cards ({total_rulesets} rulesets), "
        f"{len(merchants)} merchants, {len(campaigns)} campaigns, "
        f"{len(brand_groups)} brand groups, {len(sources)} official sources."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
