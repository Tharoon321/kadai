"""Basket helpers: turn compare_basket rows into places to buy from, with fees, best first.

A place is a nearby shop or an online app. All money math is done here with
Decimal, never in the LLM.
"""
from decimal import Decimal
from urllib.parse import quote

ZERO = Decimal("0.00")


def money(value) -> Decimal:
    """Any number from the database as rupees with 2 decimals."""
    return Decimal(str(value)).quantize(Decimal("0.01"))


def line_total(unit_price, qty: int) -> Decimal:
    """Price of one basket line: unit price times quantity."""
    return money(unit_price) * qty


def order_fees(place: dict, items_total: Decimal) -> Decimal:
    """Delivery and handling for one order. Shops have none: both are 0 in the database."""
    free_above = place["free_delivery_above"]
    delivery = ZERO if free_above is not None and items_total >= free_above else place["delivery_fee"]
    return delivery + place["handling_fee"]


def place_summary(row: dict) -> dict:
    """One compare_basket row as a place, with every total worked out in Python."""
    link = row.get("search_url")
    lines = [
        {**item, "unit_price": money(item["unit_price"]),
         "line_total": line_total(item["unit_price"], item["qty"]),
         "url": link.replace("{q}", quote(item["product_name"])) if link else None}
        for item in row["matched_items"]
    ]
    missing = list(row["items_missing"])
    items_total = sum((line["line_total"] for line in lines), ZERO)
    place = {
        "key": f"{row['seller_type']}-{row['seller_id']}",
        "type": row["seller_type"],
        "id": row["seller_id"],
        "name": row["seller_name"],
        "distance_km": row["distance_km"],
        "eta_minutes": row["eta_minutes"],
        "is_open": row["is_open"],
        "delivery_fee": money(row["delivery_fee"]),
        "free_delivery_above": None if row["free_delivery_above"] is None else money(row["free_delivery_above"]),
        "handling_fee": money(row["handling_fee"]),
        "min_order": money(row["min_order"]),
        "items_found": len(lines),
        "items_missing": missing,
        "complete": not missing,
        "matched_items": lines,
        "items_total": items_total,
    }
    place["fees"] = order_fees(place, items_total)
    place["total"] = items_total + place["fees"]
    place["below_minimum"] = max(place["min_order"] - items_total, ZERO)  # how much more must be added
    return place


def rank_places(places: list[dict]) -> list[dict]:
    """Most items first, then places that take the order now, then cheapest, then nearest."""
    return sorted(places, key=lambda p: (
        -p["items_found"], not p["is_open"] or p["below_minimum"] > 0, p["total"],
        Decimal(str(p["distance_km"] if p["distance_km"] is not None else 0)), p["name"]))


def compare_places(rows: list[dict]) -> list[dict]:
    """compare_basket rows -> places, best first."""
    return rank_places([place_summary(row) for row in rows])


def compared_sizes(places: list[dict], count: int) -> list[str | None]:
    """The pack size each item was compared in, by position. None if nobody sells it."""
    sizes = {line["pos"]: line["wanted_unit"] for place in places for line in place["matched_items"]}
    return [sizes.get(pos) for pos in range(1, count + 1)]


def retry_names(cleaned: list[str], typed: list[str], places: list[dict]) -> list[str] | None:
    """Names for a second comparison, or None if there's nothing to retry.

    An item the AI renamed that nobody has (e.g. "onion" wrongly turned into
    "vengayam") goes back to what the customer typed. Same idea as search,
    which retries with the raw text when the cleaned name finds nothing.
    """
    def found_somewhere(name: str) -> bool:
        return any(name not in place["items_missing"] for place in places)

    retry = [raw if raw and raw != name and not found_somewhere(name) else name
             for name, raw in zip(cleaned, typed, strict=True)]
    return retry if retry != cleaned else None
