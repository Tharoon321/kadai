"""services/orders.py: every status change, who may make it, and cancelling."""
import pytest

from app.services.orders import (
    FLOWS,
    StatusError,
    allowed_changes,
    check_transition,
    needs_pickup_code,
    next_status,
)

# Full happy paths: (mode, [(new status, who sets it), ...])
HAPPY_PATHS = [
    ("pickup", [("confirmed", "shopkeeper"), ("packed", "shopkeeper"), ("picked_up", "shopkeeper")]),
    ("store_delivery", [("confirmed", "shopkeeper"), ("packed", "shopkeeper"),
                        ("out_for_delivery", "shopkeeper"), ("delivered", "shopkeeper")]),
    ("app_delivery", [("confirmed", "shopkeeper"), ("packed", "shopkeeper"), ("picked_up", "delivery"),
                      ("out_for_delivery", "delivery"), ("delivered", "delivery")]),
]


@pytest.mark.parametrize("mode, steps", HAPPY_PATHS)
def test_happy_path_is_allowed(mode, steps):
    current = "placed"
    for new, actor in steps:
        check_transition(mode, current, new, actor)  # must not raise
        current = new
    assert current == FLOWS[mode][-1]


@pytest.mark.parametrize("mode, current, new", [
    ("pickup", "placed", "packed"),                     # skips confirmed
    ("pickup", "packed", "delivered"),                  # pickup orders are never delivered
    ("pickup", "packed", "out_for_delivery"),
    ("store_delivery", "packed", "picked_up"),          # the shop delivers itself, no pickup step
    ("app_delivery", "confirmed", "out_for_delivery"),  # skips packed and picked_up
    ("app_delivery", "packed", "placed"),               # can't go backwards
    ("app_delivery", "placed", "placed"),               # same status
])
def test_skipping_or_going_back_is_rejected(mode, current, new):
    with pytest.raises(StatusError) as err:
        check_transition(mode, current, new, "shopkeeper")
    assert err.value.http_status == 400


@pytest.mark.parametrize("mode, current, new, actor", [
    ("pickup", "placed", "confirmed", "customer"),
    ("pickup", "packed", "picked_up", "delivery"),
    ("app_delivery", "packed", "picked_up", "shopkeeper"),       # only the partner collects it
    ("app_delivery", "out_for_delivery", "delivered", "customer"),
    ("store_delivery", "out_for_delivery", "delivered", "delivery"),
])
def test_wrong_person_gets_403(mode, current, new, actor):
    with pytest.raises(StatusError) as err:
        check_transition(mode, current, new, actor)
    assert err.value.http_status == 403


@pytest.mark.parametrize("mode, finished", [
    ("pickup", "picked_up"), ("store_delivery", "delivered"), ("app_delivery", "delivered"),
    ("app_delivery", "cancelled"),
])
def test_finished_orders_cannot_change(mode, finished):
    with pytest.raises(StatusError, match="already"):
        check_transition(mode, finished, "cancelled", "shopkeeper")
    assert next_status(mode, finished) is None


def test_customer_can_cancel_only_before_confirmation():
    check_transition("pickup", "placed", "cancelled", "customer")
    with pytest.raises(StatusError) as err:
        check_transition("pickup", "confirmed", "cancelled", "customer")
    assert err.value.http_status == 403
    assert "Call the shop" in str(err.value)


@pytest.mark.parametrize("current", ["placed", "confirmed", "packed"])
def test_shop_can_cancel_until_packed(current):
    check_transition("app_delivery", current, "cancelled", "shopkeeper")


@pytest.mark.parametrize("current", ["picked_up", "out_for_delivery"])
def test_nobody_cancels_after_it_leaves_the_shop(current):
    with pytest.raises(StatusError, match="left the shop"):
        check_transition("app_delivery", current, "cancelled", "shopkeeper")


def test_delivery_partner_cannot_cancel():
    with pytest.raises(StatusError) as err:
        check_transition("app_delivery", "packed", "cancelled", "delivery")
    assert err.value.http_status == 403


def test_allowed_changes_drive_the_buttons():
    assert allowed_changes("app_delivery", "placed", "shopkeeper") == ["confirmed", "cancelled"]
    assert allowed_changes("app_delivery", "placed", "customer") == ["cancelled"]
    assert allowed_changes("app_delivery", "packed", "delivery") == ["picked_up"]
    assert allowed_changes("app_delivery", "packed", "customer") == []
    assert allowed_changes("pickup", "picked_up", "shopkeeper") == []


def test_pickup_code_needed_only_to_hand_over_pickup_orders():
    assert needs_pickup_code("pickup", "picked_up")
    assert not needs_pickup_code("app_delivery", "picked_up")
    assert not needs_pickup_code("pickup", "packed")
