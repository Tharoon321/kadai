"""The best way to buy a basket: from one place, or split across up to three.

Python decides everything here. The LLM only words the facts at the end.
"""
from collections import Counter
from decimal import Decimal
from itertools import combinations

from app.services.basket import ZERO, order_fees

MAX_STOPS = 3
MAX_CANDIDATES = 12                 # enough places to choose from, and still fast
EXTRA_STOP_WORTH = Decimal(20)      # one more place must save at least this much
REFUSED = Decimal(1_000_000)        # cost of an order an app would not accept


def _candidates(places: list[dict]) -> list[dict]:
    """Places you can buy from now. If there are many: the best single place, enough places
    to cover every item, then the ones that are often among the cheapest."""
    usable = [p for p in places if p["is_open"]]
    if len(usable) <= MAX_CANDIDATES:
        return usable
    accepting = [p for p in usable if _stop_cost(p, p["items_total"]) < REFUSED]
    chosen = sorted(accepting, key=lambda p: (-p["items_found"], p["total"]))[:1]
    items = {p["key"]: {line["pos"] for line in p["matched_items"]} for p in usable}
    left = set().union(*items.values()).difference(*(items[p["key"]] for p in chosen))
    while left and len(chosen) < MAX_CANDIDATES:
        chosen.append(max(usable, key=lambda p: (len(items[p["key"]] & left), -p["total"])))
        left -= items[chosen[-1]["key"]]

    offers: dict[int, list] = {}
    for place in usable:
        for line in place["matched_items"]:
            offers.setdefault(line["pos"], []).append((line["line_total"], place["key"]))
    often_cheap = Counter(key for lines in offers.values() for _, key in sorted(lines)[:MAX_STOPS])
    rest = [p for p in usable if p not in chosen]
    rest.sort(key=lambda p: (-often_cheap[p["key"]], -p["items_found"], p["total"]))
    return (chosen + rest)[:MAX_CANDIDATES]


def _stop_cost(place: dict, items_total: Decimal) -> Decimal:
    """What one place costs with its fees. Nothing if nothing is bought there."""
    if items_total == 0:
        return ZERO
    if items_total < place["min_order"]:
        return REFUSED
    return items_total + order_fees(place, items_total)


def _improve(places: tuple, prices: list[dict], choice: dict[int, int]) -> tuple[Decimal, dict]:
    """Move one item at a time to another place while that lowers the total, fees included."""
    sums = [ZERO] * len(places)
    for pos, place in choice.items():
        sums[place] += prices[place][pos]
    improved = True
    while improved:
        improved = False
        for pos, old in choice.items():
            for new in range(len(places)):
                old = choice[pos]
                if new == old or pos not in prices[new]:
                    continue
                left, added = sums[old] - prices[old][pos], sums[new] + prices[new][pos]
                before = _stop_cost(places[old], sums[old]) + _stop_cost(places[new], sums[new])
                if _stop_cost(places[old], left) + _stop_cost(places[new], added) < before:
                    sums[old], sums[new], choice[pos] = left, added, new
                    improved = True
    return sum((_stop_cost(p, s) for p, s in zip(places, sums, strict=True)), ZERO), choice


def _buy_from(places: tuple) -> tuple[Decimal, dict]:
    """The cheapest way found to buy everything these places have: (cost, item position -> place index)."""
    prices = [{line["pos"]: line["line_total"] for line in place["matched_items"]} for place in places]
    sellers = {pos: [i for i, lines in enumerate(prices) if pos in lines]
               for pos in sorted({pos for lines in prices for pos in lines})}
    # Start from the cheapest place for each item, and from "as much as possible in one place",
    # which can reach free delivery or a minimum order that moving single items can't.
    starts = [{pos: min(own, key=lambda i: prices[i][pos]) for pos, own in sellers.items()}]
    if len(places) > 1:
        starts += [{pos: i if i in own else starts[0][pos] for pos, own in sellers.items()}
                   for i in range(len(places))]
    return min((_improve(places, prices, start) for start in starts), key=lambda found: found[0])


def _as_plan(places: tuple, choice: dict[int, int], names: list[str]) -> dict:
    """The chosen places as stops, each with its lines and totals."""
    stops = []
    for i, place in enumerate(places):
        lines = [line for line in place["matched_items"] if choice.get(line["pos"]) == i]
        if not lines:
            continue
        items_total = sum((line["line_total"] for line in lines), ZERO)
        fees = order_fees(place, items_total)
        stops.append({**{k: place[k] for k in ("key", "type", "id", "name", "distance_km", "eta_minutes")},
                      "lines": lines, "items_total": items_total, "fees": fees, "total": items_total + fees})
    stops.sort(key=lambda s: (s["type"] == "online", -len(s["lines"]), s["name"]))  # local shops first
    return {
        "stops": stops,
        "items_found": len(choice),
        "items_missing": [name for pos, name in enumerate(names, start=1) if pos not in choice],
        "items_total": sum((s["items_total"] for s in stops), ZERO),
        "fees": sum((s["fees"] for s in stops), ZERO),
        "total": sum((s["total"] for s in stops), ZERO),
    }


def _rank(plan: dict) -> tuple:
    """Most items, then the lowest cost where every extra place has to be worth the trouble."""
    extra = EXTRA_STOP_WORTH * (len(plan["stops"]) - 1)
    return (-plan["items_found"], plan["total"] + extra, len(plan["stops"]),
            sum(s["distance_km"] or 0 for s in plan["stops"]))


def _and(words: list[str]) -> str:
    """['a', 'b', 'c'] -> 'a, b and c'."""
    return " and ".join([", ".join(words[:-1]), words[-1]] if len(words) > 1 else words)


def missing_notes(places: list[dict], names: list[str], bought: set[int]) -> list[str]:
    """Why each item is not in the plan: nobody has it, its shops are closed, or it needs another stop."""
    nobody, notes = [], []
    for pos, name in enumerate(names, start=1):
        if pos in bought:
            continue
        sellers = [p for p in places if any(line["pos"] == pos for line in p["matched_items"])]
        open_now = [p["name"] for p in sellers if p["is_open"]]
        if not sellers:
            nobody.append(name)
        elif open_now:
            notes.append(f"{name.capitalize()} is at {_and(open_now[:3])}, but needs one more stop or a bigger order.")
        else:
            closed = _and([p["name"] for p in sellers][:3])
            notes.append(f"{name.capitalize()} is only at shops that are closed now: {closed}.")
    return ([f"Nobody nearby or online has {_and(nobody)}."] if nobody else []) + notes


def best_plans(places: list[dict], names: list[str]) -> dict:
    """{"best", "single", "saving", "notes"} for the basket item names, in order.

    best: the cheapest way to get the most items. single: the best one place.
    saving: how much best saves over single, or None if they aren't comparable.
    notes: a sentence for each reason an item is not in the best plan.
    """
    found: dict[int, list[dict]] = {}
    candidates = _candidates(places)
    for size in range(1, MAX_STOPS + 1):
        for group in combinations(candidates, size):
            cost, choice = _buy_from(group)
            if cost < REFUSED:
                found.setdefault(size, []).append(_as_plan(group, choice, names))
    everything = [plan for plans in found.values() for plan in plans]
    if not everything:
        return {"best": None, "single": None, "saving": None, "notes": missing_notes(places, names, set())}
    best = min(everything, key=_rank)
    single = min((p for p in everything if len(p["stops"]) == 1), key=_rank, default=None)
    comparable = single and len(best["stops"]) > 1 and single["items_found"] == best["items_found"]
    bought = {line["pos"] for stop in best["stops"] for line in stop["lines"]}
    return {"best": best, "single": single, "saving": single["total"] - best["total"] if comparable else None,
            "notes": missing_notes(places, names, bought)}


def _stop_name(stop: dict) -> str:
    return stop["name"] if stop["type"] == "online" else f"{stop['name']} ({stop['distance_km']:.1f} km)"


def facts_text(plans: dict) -> str:
    """The facts as plain lines, for the LLM prompt."""
    best, single = plans["best"], plans["single"]
    lines = [f"Buy from {_stop_name(s)}, {'an online app' if s['type'] == 'online' else 'a local shop'}: "
             f"{', '.join(line['item'] for line in s['lines'])}. Cost: Rs {s['total']}" for s in best["stops"]]
    lines.append(f"Total to pay: Rs {best['total']}, including Rs {best['fees']} delivery and handling")
    if plans["saving"]:
        lines.append(f"Buying everything from {single['stops'][0]['name']} instead: Rs {single['total']}")
        lines.append(f"Saving: Rs {plans['saving']}")
    return "\n".join(lines)


def fallback_explanation(plans: dict, places: list[dict]) -> str:
    """One or two plain sentences built in Python, used when the LLM is unavailable.

    Missing items are not repeated here: the page shows plans["notes"] under it.
    """
    best, single = plans["best"], plans["single"]
    if best is None:
        if places:
            return "None of these places can take this order now: they are closed or need a bigger order."
        return "Nobody nearby or online has these items. Try a bigger distance or other names."

    if len(best["stops"]) == 1:
        first = f"Buy everything from {_stop_name(best['stops'][0])} for Rs {best['total']}."
        if best["items_missing"]:
            first = (f"Buy {_and([line['item'] for line in best['stops'][0]['lines']])} from "
                     f"{_stop_name(best['stops'][0])} for Rs {best['total']}.")
    else:
        parts = [f"{_and([line['item'] for line in s['lines']])} from {_stop_name(s)}" for s in best["stops"]]
        first = f"Buy {', then '.join(parts)}. You pay Rs {best['total']} in all."

    if best["items_missing"]:
        return first
    if plans["saving"]:
        second = f"That is Rs {plans['saving']} less than buying everything from {single['stops'][0]['name']}."
    elif len(best["stops"]) == 1:
        second = "Splitting the list would not save enough to be worth it."
    else:
        second = "No single place has everything."
    return f"{first} {second}"
