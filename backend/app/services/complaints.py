"""Wrong-price complaints: the price gap, worked out in Python, and the plain note."""
from decimal import ROUND_HALF_UP, Decimal

from app.services.basket import money


def price_gap(claimed, listed) -> dict:
    """How far the claimed price is from the listed one: {difference, percent, direction}.

    percent is a whole number, relative to the listed price. Raises ValueError
    if the prices are equal or the listed price isn't positive.
    """
    claimed, listed = money(claimed), money(listed)
    if listed <= 0:
        raise ValueError("listed price must be more than 0")
    if claimed == listed:
        raise ValueError("the claimed price is the same as the listed price")
    difference = claimed - listed
    percent = (abs(difference) / listed * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return {
        "claimed": claimed,
        "listed": listed,
        "difference": abs(difference),
        "percent": percent,
        "direction": "higher" if difference > 0 else "lower",
    }


def note_facts_text(product_name: str, gap: dict) -> str:
    """The facts as plain lines, for the LLM prompt."""
    return "\n".join([
        f"Product: {product_name}",
        f"Listed price on Kadai: Rs {gap['listed']}",
        f"Price the customer says the shop charged: Rs {gap['claimed']}",
        f"Difference: Rs {gap['difference']} ({gap['percent']}% {gap['direction']})",
    ])


def fallback_note(product_name: str, gap: dict) -> str:
    """One-line note built in Python, used when the LLM is unavailable."""
    return (f"Claimed price Rs {gap['claimed']} is {gap['percent']}% {gap['direction']} "
            f"than the listed Rs {gap['listed']} for {product_name}.")
