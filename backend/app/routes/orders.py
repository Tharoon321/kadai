"""Orders: place, list, view, change status, and retry partner assignment."""
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import check_store_owner, get_current_user, require_role
from app.db import get_db
from app.services.basket import line_total
from app.services.orders import StatusError, allowed_changes, check_transition, needs_pickup_code

router = APIRouter(prefix="/orders", tags=["orders"])

ORDER_FIELDS = "order_id, customer_id, store_id, total_amount, delivery_mode, status, pickup_code, created_at"
STATUSES = Literal["placed", "confirmed", "packed", "picked_up", "out_for_delivery", "delivered", "cancelled"]


class OrderLine(BaseModel):
    product_id: int = Field(gt=0)
    qty: int = Field(ge=1, le=100)


class OrderIn(BaseModel):
    store_id: int = Field(gt=0)
    delivery_mode: Literal["pickup", "store_delivery", "app_delivery"]
    items: list[OrderLine] = Field(min_length=1, max_length=30)


class StatusIn(BaseModel):
    status: STATUSES
    pickup_code: str | None = Field(default=None, pattern=r"^[0-9]{4}$")  # needed to hand over a pickup order


# ---------- small database helpers ----------

def _one(rows: list[dict], message: str) -> dict:
    if not rows:
        raise HTTPException(404, message)
    return rows[0]


def _load_order(db, order_id: int) -> dict:
    return _one(db.table("orders").select(ORDER_FIELDS).eq("order_id", order_id).execute().data,
                "Order not found")


def _delivery(db, order_id: int) -> dict | None:
    rows = (db.table("deliveries")
            .select("partner_id, status, assigned_at, picked_up_at, delivered_at")
            .eq("order_id", order_id).execute().data)
    return rows[0] if rows else None


def _person(db, user_id: str | None) -> dict | None:
    if not user_id:
        return None
    rows = db.table("profiles").select("full_name, phone").eq("user_id", user_id).execute().data
    return rows[0] if rows else None


def _store(db, store_id: int) -> dict:
    return _one(db.table("stores").select("store_id, name, phone, address, owner_id")
                .eq("store_id", store_id).execute().data, "Store not found")


def _actor(db, order: dict, store: dict, user: dict) -> str:
    """How the user is linked to this order: customer, shopkeeper or delivery. 404 if not at all."""
    if user["role"] == "customer" and order["customer_id"] == user["user_id"]:
        return "customer"
    if user["role"] == "shopkeeper" and store["owner_id"] == user["user_id"]:
        return "shopkeeper"
    if user["role"] == "delivery":
        delivery = _delivery(db, order["order_id"])
        if delivery and delivery["partner_id"] == user["user_id"]:
            return "delivery"
    raise HTTPException(404, "Order not found")


def order_view(db, order: dict, store: dict, actor: str) -> dict:
    """An order with its items, store, delivery and the next statuses this person may set."""
    mode = order["delivery_mode"]
    rows = (db.table("order_items").select("product_id, qty, unit_price, products(name_raw, unit)")
            .eq("order_id", order["order_id"]).execute().data)

    view = {
        **order,
        "store": {key: store[key] for key in ("store_id", "name", "phone", "address")},
        "items": [{"product_id": r["product_id"], "name": r["products"]["name_raw"],
                   "unit": r["products"]["unit"], "qty": r["qty"], "unit_price": r["unit_price"],
                   "line_total": line_total(r["unit_price"], r["qty"])} for r in rows],
        "allowed_changes": allowed_changes(mode, order["status"], actor),
    }
    # The code proves the customer is collecting, so only the customer sees it.
    if not (actor == "customer" and mode == "pickup"):
        view.pop("pickup_code")
    if actor != "customer":
        view["customer"] = _person(db, order["customer_id"])
    if mode == "store_delivery":
        view["call_store"] = store["phone"]
    if mode == "app_delivery":
        delivery = _delivery(db, order["order_id"])
        if delivery:
            delivery["partner"] = _person(db, delivery.pop("partner_id"))
        view["delivery"] = delivery
    return view


def _placed_message(view: dict) -> str:
    store = view["store"]
    mode = view["delivery_mode"]
    if mode == "pickup":
        return f"Show code {view['pickup_code']} at {store['name']} when you collect your order."
    if mode == "store_delivery":
        return f"{store['name']} will deliver your order. Call them on {store['phone']} if you need to."
    partner = (view.get("delivery") or {}).get("partner")
    if partner:
        return f"{partner['full_name']} will pick up and deliver your order."
    return "No delivery partner is free right now. The shop will find one soon."


# ---------- routes ----------

@router.post("", status_code=201)
def place_order(body: OrderIn, user: dict = Depends(require_role("customer")), db=Depends(get_db)):
    """Place an order. Stock check, order, items and stock update happen in one transaction."""
    product_ids = [line.product_id for line in body.items]
    if len(set(product_ids)) != len(product_ids):
        raise HTTPException(400, "Each product can appear only once; change its qty instead")

    order_id = db.rpc("place_order", {
        "p_customer_id": user["user_id"],
        "p_store_id": body.store_id,
        "p_delivery_mode": body.delivery_mode,
        "p_product_ids": product_ids,
        "p_qty": [line.qty for line in body.items],
    }).execute().data

    view = order_view(db, _load_order(db, order_id), _store(db, body.store_id), "customer")
    view["message"] = _placed_message(view)
    return view


@router.get("/mine")
def my_orders(user: dict = Depends(get_current_user), db=Depends(get_db)):
    """The latest 200. Customer: orders they placed. Shopkeeper: orders at their stores. Partner: their deliveries."""
    query = db.table("orders").select(ORDER_FIELDS).order("created_at", desc=True).limit(200)
    rows = []
    if user["role"] == "customer":
        rows = query.eq("customer_id", user["user_id"]).execute().data
    elif user["role"] == "shopkeeper":
        stores = db.table("stores").select("store_id").eq("owner_id", user["user_id"]).execute().data
        if stores:
            rows = query.in_("store_id", [s["store_id"] for s in stores]).execute().data
    elif user["role"] == "delivery":
        jobs = db.table("deliveries").select("order_id").eq("partner_id", user["user_id"]).execute().data
        if jobs:
            rows = query.in_("order_id", [j["order_id"] for j in jobs]).execute().data

    for row in rows:
        # only the customer sees the code, and only for pickup orders
        if user["role"] != "customer" or row["delivery_mode"] != "pickup":
            row.pop("pickup_code")
    return rows


@router.get("/{order_id}")
def get_order(order_id: int, user: dict = Depends(get_current_user), db=Depends(get_db)):
    """One order, for its customer, its shop or its delivery partner."""
    order = _load_order(db, order_id)
    store = _store(db, order["store_id"])
    return order_view(db, order, store, _actor(db, order, store, user))


@router.put("/{order_id}/status")
def change_status(order_id: int, body: StatusIn,
                  user: dict = Depends(get_current_user), db=Depends(get_db)):
    """Move an order to its next status, or cancel it. Only valid changes are allowed."""
    order = _load_order(db, order_id)
    store = _store(db, order["store_id"])
    actor = _actor(db, order, store, user)
    try:
        check_transition(order["delivery_mode"], order["status"], body.status, actor)
    except StatusError as exc:
        raise HTTPException(exc.http_status, str(exc)) from None

    if needs_pickup_code(order["delivery_mode"], body.status):
        if not body.pickup_code or not secrets.compare_digest(body.pickup_code, order["pickup_code"]):
            raise HTTPException(400, "Wrong pickup code. Ask the customer for the 4-digit code.")

    db.rpc("set_order_status", {"p_order_id": order_id, "p_from": order["status"],
                                "p_to": body.status}).execute()
    return order_view(db, _load_order(db, order_id), store, actor)


@router.post("/{order_id}/assign-partner")
def retry_assign_partner(order_id: int, user: dict = Depends(require_role("shopkeeper")),
                         db=Depends(get_db)):
    """Try again to find a delivery partner for an app-delivery order that has none."""
    order = _load_order(db, order_id)
    check_store_owner(db, order["store_id"], user)
    partner_id = db.rpc("assign_partner", {"p_order_id": order_id}).execute().data
    view = order_view(db, order, _store(db, order["store_id"]), "shopkeeper")
    view["message"] = ("Delivery partner assigned." if partner_id
                       else "No delivery partner is free nearby yet. Try again in a few minutes.")
    return view
