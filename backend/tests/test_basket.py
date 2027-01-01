"""services/basket.py: ranking and the facts behind the basket explanation."""
from decimal import Decimal

from app.services.basket import (
    best_store_facts,
    compare_stores,
    fallback_explanation,
    line_total,
    rank_stores,
    retry_names,
    store_summary,
)


def store(name, found, missing, total, km):
    return {"store_name": name, "items_found": found, "items_missing": missing,
            "basket_total": total, "distance_km": km, "is_open": True}


def test_rank_puts_complete_baskets_first_then_cheapest_then_nearest():
    stores = [
        store("Partial cheap", 1, ["eggs"], 10.0, 0.5),
        store("Full far", 2, [], 100.0, 3.0),
        store("Full near", 2, [], 100.0, 1.0),
        store("Full cheap", 2, [], 90.0, 4.0),
    ]
    assert [s["store_name"] for s in rank_stores(stores)] == [
        "Full cheap", "Full near", "Full far", "Partial cheap"]


def test_saving_is_exact_money():
    facts = best_store_facts([store("A", 2, [], 70.1, 1.0), store("B", 2, [], 70.3, 2.0)])
    assert facts["saving"] == Decimal("0.20")  # not 0.19999999999999 from floats
    assert fallback_explanation(facts) == (
        "A has all 2 items for Rs 70.10, 1.0 km away. That is Rs 0.20 less than B.")


def test_same_price_mentions_distance():
    facts = best_store_facts([store("A", 2, [], 50, 1.0), store("B", 2, [], 50, 2.0)])
    assert fallback_explanation(facts).endswith("B costs the same but is farther away.")


def test_partial_basket_lists_missing_items():
    facts = best_store_facts([store("A", 1, ["eggs", "milk"], 30, 1.26)])
    assert facts["items_wanted"] == 3
    assert facts["distance_km"] == Decimal("1.3")
    assert fallback_explanation(facts) == (
        "A has 1 of your 3 items for Rs 30.00, 1.3 km away. It does not have eggs, milk.")


def test_no_stores():
    assert best_store_facts([]) is None
    assert fallback_explanation(None).startswith("None of the nearby shops")


# ---------- compare_basket rows -> store summaries ----------

def sql_row(store_id, name, km, lines, missing):
    """A row shaped like the compare_basket SQL function returns it."""
    return {"store_id": store_id, "store_name": name, "distance_km": km, "is_open": True,
            "items_found": len(lines), "items_missing": missing, "basket_total": 0,
            "matched_items": [{"item": item, "product_id": i, "qty": qty, "unit_price": price}
                              for i, (item, qty, price) in enumerate(lines, start=1)]}


def test_line_total():
    assert line_total(12.5, 3) == Decimal("37.50")
    assert line_total(0.1, 3) == Decimal("0.30")  # floats would give 0.30000000000000004


def test_store_summary_adds_up_lines_in_python():
    summary = store_summary(sql_row(1, "A", 1.2, [("tomato", 2, 28), ("onion", 3, 36.5)], []))
    assert [line["line_total"] for line in summary["matched_items"]] == [Decimal("56.00"), Decimal("109.50")]
    assert summary["basket_total"] == Decimal("165.50")
    assert summary["complete"] is True
    assert summary["items_found"] == 2


def test_store_summary_with_missing_items():
    summary = store_summary(sql_row(1, "A", 1.2, [("eggs", 1, 72)], ["tomato", "onion"]))
    assert summary["complete"] is False
    assert summary["items_missing"] == ["tomato", "onion"]
    assert summary["basket_total"] == Decimal("72.00")


def test_compare_stores_ranks_complete_first_even_if_dearer():
    rows = [
        sql_row(1, "Cheap but missing eggs", 0.5, [("tomato", 1, 28), ("onion", 1, 36)], ["eggs"]),
        sql_row(2, "Has everything", 2.4, [("tomato", 1, 34), ("onion", 1, 42), ("eggs", 1, 72)], []),
        sql_row(3, "Has everything, dearer", 1.0, [("tomato", 1, 40), ("onion", 1, 45), ("eggs", 1, 78)], []),
    ]
    ranked = compare_stores(rows)
    assert [s["store_name"] for s in ranked] == [
        "Has everything", "Has everything, dearer", "Cheap but missing eggs"]
    assert ranked[0]["basket_total"] == Decimal("148.00")
    # and the explanation facts compare the two complete stores
    facts = best_store_facts(ranked)
    assert facts["next_store"] == "Has everything, dearer"
    assert facts["saving"] == Decimal("15.00")


def test_compare_stores_with_no_rows():
    assert compare_stores([]) == []


# ---------- retry when the AI renames an item into something no shop has ----------

def missing(name, items_missing):
    return {"store_name": name, "items_missing": items_missing}


def test_retry_uses_typed_word_when_ai_word_found_nowhere():
    stores = [missing("A", ["vengayam"]), missing("B", ["vengayam", "eggs"])]
    assert retry_names(["tomato", "vengayam", "eggs"], ["tomato", "onion", "eggs"], stores) == [
        "tomato", "onion", "eggs"]


def test_no_retry_when_ai_word_is_found():
    stores = [missing("A", []), missing("B", ["tomato"])]
    assert retry_names(["tomato"], ["thakkali"], stores) is None


def test_no_retry_when_nothing_was_renamed():
    stores = [missing("A", ["saffron"])]
    assert retry_names(["saffron"], ["saffron"], stores) is None


def test_retry_when_no_shop_matched_anything():
    assert retry_names(["vengayam"], ["onion"], []) == ["onion"]
