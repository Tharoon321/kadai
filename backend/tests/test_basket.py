"""services/basket.py: ranking and the facts behind the basket explanation."""
from decimal import Decimal

from app.services.basket import best_store_facts, fallback_explanation, rank_stores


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
