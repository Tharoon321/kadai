"""Basket helpers: rank compare_basket rows and describe the best store.

All money and distance math happens here with Decimal, never in the LLM.
"""
from decimal import Decimal


def money(value) -> Decimal:
    """Any number from the database as rupees with 2 decimals."""
    return Decimal(str(value)).quantize(Decimal("0.01"))


def rank_stores(stores: list[dict]) -> list[dict]:
    """Most items found first (so complete baskets first), then cheapest, then nearest."""
    return sorted(
        stores,
        key=lambda s: (-s["items_found"], money(s["basket_total"]), Decimal(str(s["distance_km"]))),
    )


def line_total(unit_price, qty: int) -> Decimal:
    """Price of one basket line: unit price times quantity."""
    return money(unit_price) * qty


def store_summary(row: dict) -> dict:
    """One compare_basket row with every line total and the basket total worked out in Python."""
    lines = [
        {**item, "unit_price": money(item["unit_price"]), "line_total": line_total(item["unit_price"], item["qty"])}
        for item in (row.get("matched_items") or [])
    ]
    missing = list(row.get("items_missing") or [])
    return {
        "store_id": row["store_id"],
        "store_name": row["store_name"],
        "distance_km": row["distance_km"],
        "is_open": row["is_open"],
        "items_found": len(lines),
        "items_missing": missing,
        "complete": not missing,
        "basket_total": sum((line["line_total"] for line in lines), Decimal("0.00")),
        "matched_items": lines,
    }


def compare_stores(rows: list[dict]) -> list[dict]:
    """compare_basket rows -> store summaries, best first."""
    return rank_stores([store_summary(row) for row in rows])


def retry_names(cleaned: list[str], typed: list[str], stores: list[dict]) -> list[str] | None:
    """Names for a second comparison, or None if there's nothing to retry.

    An item the AI renamed that no shop has (e.g. "onion" wrongly turned into
    "vengayam") goes back to what the customer typed. Same idea as search,
    which retries with the raw text when the cleaned name finds nothing.
    """
    def found_somewhere(name: str) -> bool:
        return any(name not in store["items_missing"] for store in stores)

    retry = [raw if raw and raw != name and not found_somewhere(name) else name
             for name, raw in zip(cleaned, typed, strict=True)]
    return retry if retry != cleaned else None


def best_store_facts(stores: list[dict]) -> dict | None:
    """The facts about the best store that an explanation may mention. None if no stores."""
    if not stores:
        return None
    ranked = rank_stores(stores)
    best = ranked[0]
    facts = {
        "store": best["store_name"],
        "items_found": best["items_found"],
        "items_wanted": best["items_found"] + len(best["items_missing"]),
        "missing": list(best["items_missing"]),
        "total": money(best["basket_total"]),
        "distance_km": round(Decimal(str(best["distance_km"])), 1),
        "is_open": bool(best["is_open"]),
    }
    # compare with the next store that has the same number of items
    runner_up = next((s for s in ranked[1:] if s["items_found"] == best["items_found"]), None)
    if runner_up:
        facts["next_store"] = runner_up["store_name"]
        facts["saving"] = money(runner_up["basket_total"]) - facts["total"]
    return facts


def facts_text(facts: dict) -> str:
    """The facts as plain lines, for the LLM prompt."""
    lines = [
        f"Store: {facts['store']}",
        f"Items found: {facts['items_found']} of {facts['items_wanted']}",
        f"Missing items: {', '.join(facts['missing']) or 'none'}",
        f"Basket total: Rs {facts['total']}",
        f"Distance: {facts['distance_km']} km",
        f"Open now: {'yes' if facts['is_open'] else 'no'}",
    ]
    if "next_store" in facts:
        lines.append(f"Next best store: {facts['next_store']}")
        lines.append(f"Saving compared with next best store: Rs {facts['saving']}")
    return "\n".join(lines)


def fallback_explanation(facts: dict | None) -> str:
    """Two plain sentences built in Python, used when the LLM is unavailable."""
    if facts is None:
        return "None of the nearby shops have these items. Try a bigger radius or fewer items."

    if facts["items_found"] == facts["items_wanted"]:
        first = (f"{facts['store']} has all {facts['items_wanted']} items "
                 f"for Rs {facts['total']}, {facts['distance_km']} km away.")
    else:
        first = (f"{facts['store']} has {facts['items_found']} of your {facts['items_wanted']} items "
                 f"for Rs {facts['total']}, {facts['distance_km']} km away.")

    if facts["missing"]:
        second = f"It does not have {', '.join(facts['missing'])}."
    elif "next_store" not in facts:
        second = "No other nearby shop has every item."
    elif facts["saving"] > 0:
        second = f"That is Rs {facts['saving']} less than {facts['next_store']}."
    else:
        second = f"{facts['next_store']} costs the same but is farther away."
    return f"{first} {second}"
