"""services/plan.py: the cheapest way to buy a basket from up to three places."""
import random
import time
from decimal import Decimal
from itertools import combinations, product

from app.services.plan import MAX_STOPS, best_plans, facts_text, fallback_explanation


def place(name, prices, km=1.0, online=False, fee=0, free_above=None, handling=0, minimum=0, is_open=True):
    """prices: {item position: price}."""
    total = sum((Decimal(p) for p in prices.values()), Decimal(0))
    return {"key": name, "type": "online" if online else "shop", "id": 1, "name": name, "is_open": is_open,
            "distance_km": None if online else km, "eta_minutes": 10 if online else None,
            "delivery_fee": Decimal(fee), "free_delivery_above": free_above and Decimal(free_above),
            "handling_fee": Decimal(handling), "min_order": Decimal(minimum),
            "items_found": len(prices), "items_total": total, "total": total,
            "matched_items": [{"pos": pos, "item": f"item{pos}", "line_total": Decimal(price)}
                              for pos, price in prices.items()]}


def names(count):
    return [f"item{pos}" for pos in range(1, count + 1)]


def bought(plan):
    return {stop["name"]: [line["pos"] for line in stop["lines"]] for stop in plan["stops"]}


def test_split_when_it_saves_more_than_the_fees():
    plans = best_plans([place("Shop", {1: 30, 2: 200}),
                        place("App", {1: 60, 2: 120}, online=True, fee=25, handling=5)], names(2))
    assert bought(plans["best"]) == {"Shop": [1], "App": [2]}
    assert (plans["best"]["items_total"], plans["best"]["fees"], plans["best"]["total"]) == (150, 30, 180)
    assert bought(plans["single"]) == {"App": [1, 2]}
    assert plans["saving"] == 30


def test_one_place_when_fees_eat_the_saving():
    plans = best_plans([place("Shop", {1: 30, 2: 100}),
                        place("App", {1: 60, 2: 80}, online=True, fee=25)], names(2))
    assert bought(plans["best"]) == {"Shop": [1, 2]}
    assert plans["saving"] is None


def test_a_few_rupees_are_not_worth_another_stop():
    plans = best_plans([place("A", {1: 30, 2: 50}), place("B", {1: 45, 2: 40})], names(2))
    assert bought(plans["best"]) == {"A": [1, 2]}


def test_split_when_no_place_has_everything():
    plans = best_plans([place("A", {1: 30}), place("B", {2: 40})], names(3))
    assert bought(plans["best"]) == {"A": [1], "B": [2]}
    assert plans["best"]["items_missing"] == ["item3"]
    assert plans["saving"] is None  # one place would have fewer items, so there is nothing to compare


def test_closed_shops_are_left_out():
    plans = best_plans([place("Closed", {1: 10}, is_open=False), place("Open", {1: 30})], names(1))
    assert bought(plans["best"]) == {"Open": [1]}


def test_minimum_order_is_respected():
    only = [place("App", {1: 24}, online=True, minimum=99)]
    refused = best_plans(only, names(1))
    assert (refused["best"], refused["single"], refused["saving"]) == (None, None, None)
    # item 2 alone is cheapest in the app but below its minimum, so item 1 moves there too
    plans = best_plans([place("Shop", {1: 60}), place("App", {1: 62, 2: 50}, online=True, minimum=99)], names(2))
    assert bought(plans["best"]) == {"App": [1, 2]}


def test_moves_items_to_reach_free_delivery():
    plans = best_plans([place("Shop", {1: 50, 2: 50, 3: 300}),
                        place("App", {1: 52, 2: 52, 3: 100}, online=True, fee=40, free_above=199)], names(3))
    assert bought(plans["best"]) == {"App": [1, 2, 3]}
    assert plans["best"]["total"] == 204


def test_nothing_found():
    plans = best_plans([], names(1))
    assert plans["best"] is None
    assert fallback_explanation(plans, []).startswith("Nobody nearby or online")


def test_notes_say_why_an_item_is_left_out():
    places = [place("A", {1: 30}), place("Night", {2: 40}, is_open=False),
              place("App", {3: 20}, online=True, minimum=99)]
    assert best_plans(places, names(5))["notes"] == [
        "Nobody nearby or online has item4 and item5.",
        "Item2 is only at shops that are closed now: Night.",
        "Item3 is at App, but needs one more stop or a bigger order."]
    assert best_plans(places[:1], names(1))["notes"] == []


def test_many_places_keep_the_best_single_one_and_rare_items():
    """More places than MAX_CANDIDATES: a shop that is never the cheapest must not be forgotten."""
    cheap = [place(f"C{i}", {pos: 10}) for i in range(5) for pos in range(1, 6)]
    for i, p in enumerate(cheap):
        p["key"] = p["name"] = f"C{i}"
    plans = best_plans([*cheap, place("All", {p: 12 for p in range(1, 6)}), place("Rare", {6: 500})], names(6))
    assert bought(plans["best"]) == {"All": [1, 2, 3, 4, 5], "Rare": [6]}
    assert bought(plans["single"]) == {"All": [1, 2, 3, 4, 5]}


def cheapest_possible(places, count):
    """Try every item in every place: slow, but certainly right."""
    best = None
    for group in combinations(places, min(MAX_STOPS, len(places))):
        options = [[p for p in group if any(line["pos"] == pos for line in p["matched_items"])]
                   for pos in range(1, count + 1)]
        for choice in product(*options):
            sums = {}
            for pos, chosen in enumerate(choice, start=1):
                price = next(line["line_total"] for line in chosen["matched_items"] if line["pos"] == pos)
                sums[chosen["name"]] = sums.get(chosen["name"], 0) + price
            cost = 20 * (len(sums) - 1)
            for p in group:
                items = sums.get(p["name"], 0)
                if items:
                    free = p["free_delivery_above"] is not None and items >= p["free_delivery_above"]
                    cost += items + (0 if free else p["delivery_fee"]) + p["handling_fee"]
                    if items < p["min_order"]:
                        cost += 10**6
            best = cost if best is None else min(best, cost)
    return best


def test_plans_match_trying_every_combination():
    """Moving one item at a time can miss a better split, so check it stays rare and small."""
    rng = random.Random(7)
    misses = []
    for _ in range(120):
        places = [place(f"S{i}", {p: rng.randint(10, 150) for p in range(1, 6)}) for i in range(2)]
        places += [place(f"O{i}", {p: rng.randint(10, 150) for p in range(1, 6)}, online=True,
                         fee=25, free_above=199, handling=10, minimum=rng.choice([0, 99])) for i in range(2)]
        best = best_plans(places, names(5))["best"]
        gap = best["total"] + 20 * (len(best["stops"]) - 1) - cheapest_possible(places, 5)
        assert gap >= 0
        if gap:
            misses.append(gap)
    assert len(misses) <= 2 and sum(misses) <= 40, misses


def test_a_full_basket_in_a_busy_area_is_quick():
    rng = random.Random(1)
    places = [place(f"P{i}", {p: rng.randint(10, 300) for p in range(1, 31) if rng.random() < 0.8},
                    online=i < 6, fee=25, free_above=199, handling=10) for i in range(60)]
    start = time.perf_counter()
    assert best_plans(places, names(30))["best"]["items_found"] == 30
    assert time.perf_counter() - start < 3


def test_explanations():
    split = best_plans([place("Shop", {1: 30, 2: 200}, km=1.26),
                        place("App", {1: 60, 2: 120}, online=True, fee=25, handling=5)], names(2))
    assert fallback_explanation(split, [1]) == (
        "Buy item1 from Shop (1.3 km), then item2 from App. You pay Rs 180.00 in all. "
        "That is Rs 30.00 less than buying everything from App.")
    assert "Saving: Rs 30.00" in facts_text(split)
    one = best_plans([place("Shop", {1: 30}, km=2)], names(2))
    assert fallback_explanation(one, [1]) == "Buy item1 from Shop (2.0 km) for Rs 30.00."
    assert one["notes"] == ["Nobody nearby or online has item2."]
    refused = best_plans([place("App", {1: 24}, online=True, minimum=99)], names(1))
    assert "bigger order" in fallback_explanation(refused, [1])
