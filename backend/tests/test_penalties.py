"""services/penalties.py: tiers 1 warning, 2 fine Rs 500, 3 suspend 7 days, 4+ block."""
from decimal import Decimal

import pytest

from app.services.penalties import describe, penalty_plan, suggested_penalty, suggested_type


@pytest.mark.parametrize("count, expected", [
    (0, None), (1, "warning"), (2, "fine"), (3, "suspend"), (4, "block"), (5, "block"), (40, "block"),
])
def test_suggested_type_by_complaint_count(count, expected):
    assert suggested_type(count) == expected


def test_negative_count_is_an_error():
    with pytest.raises(ValueError):
        suggested_type(-1)


def test_suggested_penalty_fills_in_defaults():
    assert suggested_penalty(0) is None
    assert suggested_penalty(1) == {"type": "warning", "fine_amount": None, "suspend_days": None,
                                    "approved_complaints": 1, "label": "Warning"}
    assert suggested_penalty(2) == {"type": "fine", "fine_amount": Decimal("500.00"), "suspend_days": None,
                                    "approved_complaints": 2, "label": "Fine Rs 500.00 from wallet"}
    assert suggested_penalty(3) == {"type": "suspend", "fine_amount": None, "suspend_days": 7,
                                    "approved_complaints": 3, "label": "Suspend for 7 days"}
    assert suggested_penalty(6)["type"] == "block"


def test_admin_can_override_with_other_amounts():
    assert penalty_plan("fine", fine_amount="250") == {"type": "fine", "fine_amount": Decimal("250.00"),
                                                       "suspend_days": None}
    assert penalty_plan("suspend", suspend_days=30)["suspend_days"] == 30
    assert penalty_plan("block") == {"type": "block", "fine_amount": None, "suspend_days": None}


@pytest.mark.parametrize("args", [
    ("ban",),                                   # unknown type
    ("warning", 100),                           # a warning has no amount
    ("block", None, 7),                         # a block has no days
    ("fine", 0),                                # fine must be positive
    ("fine", -50),
    ("fine", "lots"),
    ("fine", 100001),                           # over the maximum
    ("suspend", None, 0),                       # days out of range
    ("suspend", None, 91),
])
def test_invalid_penalties_are_rejected(args):
    with pytest.raises(ValueError):
        penalty_plan(*args)


def test_describe():
    assert describe(penalty_plan("fine", fine_amount=750)) == "Fine Rs 750.00 from wallet"
    assert describe(penalty_plan("suspend", suspend_days=14)) == "Suspend for 14 days"
