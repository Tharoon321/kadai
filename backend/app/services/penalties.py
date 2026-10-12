"""Penalty tiers, from approved complaints against a store in the last 90 days:

  1 = warning, 2 = fine Rs 500 from the wallet, 3 = suspend 7 days, 4 or more = block.

The admin sees the suggested tier and may choose a different one.
"""
from decimal import Decimal, InvalidOperation

PENALTY_TYPES = ("warning", "fine", "suspend", "block")
TIERS = {1: "warning", 2: "fine", 3: "suspend"}  # 4 or more: block
FINE_AMOUNT = Decimal("500.00")
MAX_FINE = Decimal("100000.00")
SUSPEND_DAYS = 7
MAX_SUSPEND_DAYS = 90


def suggested_type(approved_complaints: int) -> str | None:
    """The penalty for this many approved complaints. None if there are none."""
    if approved_complaints < 0:
        raise ValueError("complaint count can't be negative")
    if approved_complaints == 0:
        return None
    return TIERS.get(approved_complaints, "block")


def penalty_plan(penalty_type: str, fine_amount=None, suspend_days: int | None = None) -> dict:
    """Check a penalty and fill in defaults. Raises ValueError for anything invalid.

    Returns {type, fine_amount, suspend_days}; the last two are None when they don't apply.
    """
    if penalty_type not in PENALTY_TYPES:
        raise ValueError(f"penalty type must be one of {', '.join(PENALTY_TYPES)}")

    if penalty_type != "fine" and fine_amount is not None:
        raise ValueError("only a fine has an amount")
    if penalty_type != "suspend" and suspend_days is not None:
        raise ValueError("only a suspension has a number of days")

    amount = None
    if penalty_type == "fine":
        try:
            amount = FINE_AMOUNT if fine_amount is None else Decimal(str(fine_amount)).quantize(Decimal("0.01"))
        except InvalidOperation:
            raise ValueError("fine amount must be a number") from None
        if not Decimal("0") < amount <= MAX_FINE:
            raise ValueError(f"fine must be more than 0 and at most Rs {MAX_FINE}")

    days = None
    if penalty_type == "suspend":
        days = SUSPEND_DAYS if suspend_days is None else suspend_days
        if not 1 <= days <= MAX_SUSPEND_DAYS:
            raise ValueError(f"suspension must be 1 to {MAX_SUSPEND_DAYS} days")

    return {"type": penalty_type, "fine_amount": amount, "suspend_days": days}


def suggested_penalty(approved_complaints: int) -> dict | None:
    """The full suggested penalty with its default amount or days, plus a label for the admin."""
    penalty_type = suggested_type(approved_complaints)
    if penalty_type is None:
        return None
    plan = penalty_plan(penalty_type)
    return {**plan, "approved_complaints": approved_complaints, "label": describe(plan)}


def describe(plan: dict) -> str:
    """Short label, e.g. 'Fine Rs 500.00 from wallet'."""
    if plan["type"] == "fine":
        return f"Fine Rs {plan['fine_amount']} from wallet"
    if plan["type"] == "suspend":
        return f"Suspend for {plan['suspend_days']} days"
    return {"warning": "Warning", "block": "Block"}[plan["type"]]
