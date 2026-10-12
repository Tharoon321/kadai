"""Order status rules: which status comes next, and who may set it.

Each delivery mode has its own path:
  pickup:         placed -> confirmed -> packed -> picked_up (customer collected it)
  store_delivery: placed -> confirmed -> packed -> out_for_delivery -> delivered
  app_delivery:   placed -> confirmed -> packed -> picked_up (by partner)
                  -> out_for_delivery -> delivered
An order can be cancelled until it leaves the shop: the customer only
before the shop confirms it, the shop until it is packed.
"""

FLOWS = {
    "pickup": ["placed", "confirmed", "packed", "picked_up"],
    "store_delivery": ["placed", "confirmed", "packed", "out_for_delivery", "delivered"],
    "app_delivery": ["placed", "confirmed", "packed", "picked_up", "out_for_delivery", "delivered"],
}

# Who moves an order INTO each status, per mode.
MOVERS = {
    "pickup": {"confirmed": "shopkeeper", "packed": "shopkeeper", "picked_up": "shopkeeper"},
    "store_delivery": {"confirmed": "shopkeeper", "packed": "shopkeeper",
                       "out_for_delivery": "shopkeeper", "delivered": "shopkeeper"},
    "app_delivery": {"confirmed": "shopkeeper", "packed": "shopkeeper",
                     "picked_up": "delivery", "out_for_delivery": "delivery", "delivered": "delivery"},
}

CANCEL_FROM = {"shopkeeper": {"placed", "confirmed", "packed"}, "customer": {"placed"}}


class StatusError(Exception):
    """A status change that isn't allowed. http_status is 400 (wrong step) or 403 (wrong person)."""

    def __init__(self, message: str, http_status: int = 400):
        super().__init__(message)
        self.http_status = http_status


def is_finished(mode: str, status: str) -> bool:
    """True once an order is delivered, collected or cancelled."""
    return status == "cancelled" or status == FLOWS[mode][-1]


def next_status(mode: str, status: str) -> str | None:
    """The next step on the normal path, or None if the order is finished."""
    if is_finished(mode, status):
        return None
    flow = FLOWS[mode]
    return flow[flow.index(status) + 1]


def check_transition(mode: str, current: str, new: str, actor: str) -> None:
    """Raise StatusError unless `actor` may move an order from `current` to `new`.

    actor is "customer", "shopkeeper" or "delivery".
    """
    if mode not in FLOWS or current not in FLOWS[mode] + ["cancelled"]:
        raise StatusError(f"Unknown delivery mode or status: {mode} / {current}")
    if is_finished(mode, current):
        raise StatusError(f"This order is already {current}")

    if new == "cancelled":
        allowed_from = CANCEL_FROM.get(actor)
        if allowed_from is None:
            raise StatusError("Only the customer or the shop can cancel an order", 403)
        if current not in allowed_from:
            if actor == "customer" and current in CANCEL_FROM["shopkeeper"]:
                raise StatusError("The shop has already confirmed this order. Call the shop to cancel.", 403)
            raise StatusError("This order has left the shop and can't be cancelled")
        return

    expected = next_status(mode, current)
    if new != expected:
        raise StatusError(f"A {current} order can only become {expected} or cancelled, not {new}")
    mover = MOVERS[mode][new]
    if actor != mover:
        who = "delivery partner" if mover == "delivery" else mover
        raise StatusError(f"Only the {who} can mark this order {new}", 403)


def allowed_changes(mode: str, current: str, actor: str) -> list[str]:
    """Every status `actor` may set next. The app uses this to show buttons."""
    options = [s for s in (next_status(mode, current), "cancelled") if s]
    allowed = []
    for status in options:
        try:
            check_transition(mode, current, status, actor)
        except StatusError:
            continue
        allowed.append(status)
    return allowed


def needs_pickup_code(mode: str, new: str) -> bool:
    """A pickup order is handed over only when the customer's code is entered."""
    return mode == "pickup" and new == "picked_up"
