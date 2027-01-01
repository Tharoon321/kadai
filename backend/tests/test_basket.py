"""services/basket.py: totals, fees, ranking and the retry with the typed word."""
from decimal import Decimal

from app.services.basket import compare_places, compared_sizes, line_total, place_summary, retry_names


def row(name, lines, missing=(), kind="shop", km=1.0, **fees):
    """A row shaped like the compare_basket SQL function returns it. lines: (item, qty, price)."""
    return {"seller_type": kind, "seller_id": 1, "seller_name": name,
            "distance_km": km if kind == "shop" else None, "eta_minutes": None if kind == "shop" else 12,
            "is_open": True, "search_url": None if kind == "shop" else "https://app.test/s?q={q}",
            "delivery_fee": 0, "free_delivery_above": None, "handling_fee": 0, "min_order": 0,
            "items_found": len(lines), "items_missing": list(missing), "basket_total": 0,
            "matched_items": [{"pos": pos, "item": item, "wanted_unit": "1 kg", "product_id": pos,
                               "product_name": item.title(), "name": item, "unit": "1 kg", "qty": qty,
                               "unit_price": price}
                              for pos, (item, qty, price) in enumerate(lines, start=1)], **fees}


def test_line_total_is_exact_money():
    assert line_total(12.5, 3) == Decimal("37.50")
    assert line_total(0.1, 3) == Decimal("0.30")  # floats would give 0.30000000000000004


def test_shop_total_has_no_fees():
    place = place_summary(row("A", [("tomato", 2, 28), ("onion", 3, 36.5)]))
    assert [line["line_total"] for line in place["matched_items"]] == [Decimal("56.00"), Decimal("109.50")]
    assert (place["items_total"], place["fees"], place["total"]) == (Decimal("165.50"), 0, Decimal("165.50"))
    assert place["complete"] and place["key"] == "shop-1"


def test_online_total_adds_fees_until_delivery_is_free():
    fees = {"delivery_fee": 25, "free_delivery_above": 199, "handling_fee": 10}
    small = place_summary(row("App", [("tomato", 1, 198)], kind="online", **fees))
    large = place_summary(row("App", [("tomato", 1, 199)], kind="online", **fees))
    assert (small["fees"], small["total"]) == (35, 233)
    assert (large["fees"], large["total"]) == (10, 209)


def test_below_minimum_says_how_much_is_missing():
    place = place_summary(row("App", [("lemon", 1, 24)], kind="online", min_order=99))
    assert place["below_minimum"] == 75


def test_online_lines_link_to_a_search_in_the_app():
    place = place_summary(row("App", [("toor dal", 1, 90)], kind="online"))
    assert place["matched_items"][0]["url"] == "https://app.test/s?q=Toor%20Dal"
    assert place_summary(row("A", [("toor dal", 1, 90)]))["matched_items"][0]["url"] is None


def test_ranking():
    """Most items, then places that take the order now, then cheapest, then nearest."""
    ranked = compare_places([
        row("Partial cheap", [("tomato", 1, 10)], ["eggs"], km=0.5),
        row("Full far", [("tomato", 1, 50), ("eggs", 1, 50)], km=3.0),
        row("Full near", [("tomato", 1, 50), ("eggs", 1, 50)], km=1.0),
        row("Needs a bigger order", [("tomato", 1, 20), ("eggs", 1, 20)], kind="online", min_order=99),
        {**row("Closed now", [("tomato", 1, 5), ("eggs", 1, 5)]), "is_open": False},
        row("Online with fees", [("tomato", 1, 40), ("eggs", 1, 40)], kind="online", delivery_fee=10),
    ])
    assert [p["name"] for p in ranked] == [
        "Online with fees", "Full near", "Full far", "Closed now", "Needs a bigger order", "Partial cheap"]


def test_compared_sizes_by_position():
    places = compare_places([row("A", [("tomato", 1, 28)], ["saffron"])])
    assert compared_sizes(places, 2) == ["1 kg", None]


# ---------- retry when the AI renames an item into something nobody has ----------

def missing(*items):
    return {"items_missing": list(items)}


def test_retry_uses_typed_word_when_ai_word_found_nowhere():
    places = [missing("vengayam"), missing("vengayam", "eggs")]
    assert retry_names(["tomato", "vengayam", "eggs"], ["tomato", "onion", "eggs"], places) == [
        "tomato", "onion", "eggs"]


def test_no_retry_when_ai_word_is_found_or_nothing_was_renamed():
    assert retry_names(["tomato"], ["thakkali"], [missing(), missing("tomato")]) is None
    assert retry_names(["saffron"], ["saffron"], [missing("saffron")]) is None


def test_retry_when_nobody_matched_anything():
    assert retry_names(["vengayam"], ["onion"], []) == ["onion"]
