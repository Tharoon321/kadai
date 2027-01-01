"""Delivery partners: go on or off duty, share location, see their jobs.

Picking up and delivering an order goes through PUT /orders/{id}/status.
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import require_role
from app.db import get_db
from app.routes.stores import fetch_stores, to_wkt
from app.services.orders import allowed_changes

router = APIRouter(prefix="/delivery", tags=["delivery"])


class PartnerUpdate(BaseModel):
    is_available: bool
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)


@router.put("/me")
def update_me(body: PartnerUpdate, user: dict = Depends(require_role("delivery")), db=Depends(get_db)):
    """Go on or off duty. Send lat and lng to update your position (needed to go on duty)."""
    if (body.lat is None) != (body.lng is None):
        raise HTTPException(400, "Send lat and lng together")
    data = {"is_available": body.is_available}
    if body.lat is not None:
        data["location"] = to_wkt(body.lat, body.lng)
    rows = (db.table("delivery_partners").update(data)
            .eq("partner_id", user["user_id"]).execute().data)
    if not rows:
        raise HTTPException(404, "No delivery partner record for this account")
    return {"partner_id": user["user_id"], "is_available": rows[0]["is_available"]}


@router.get("/me")
def get_me(user: dict = Depends(require_role("delivery")), db=Depends(get_db)):
    """Whether this partner is on duty, and their saved position (lat/lng are null if none)."""
    rows = db.rpc("get_partner", {"p_partner_id": user["user_id"]}).execute().data
    if not rows:
        raise HTTPException(404, "No delivery partner record for this account")
    me = rows[0]
    return {"partner_id": me["partner_id"], "is_available": me["is_available"],
            "has_location": me["lat"] is not None, "lat": me["lat"], "lng": me["lng"]}


@router.get("/jobs")
def my_jobs(user: dict = Depends(require_role("delivery")), db=Depends(get_db)):
    """This partner's latest 50 deliveries, with the shop to collect from and the customer."""
    jobs = (db.table("deliveries")
            .select("order_id, status, assigned_at, picked_up_at, delivered_at, "
                    "orders(status, total_amount, store_id, customer_id)")
            .eq("partner_id", user["user_id"]).order("assigned_at", desc=True).limit(50).execute().data)
    if not jobs:
        return []

    # Load each shop once and all customers together, not one query per job.
    stores = {store_id: fetch_stores(db, store_id=store_id)[0]
              for store_id in {job["orders"]["store_id"] for job in jobs}}
    people = (db.table("profiles").select("user_id, full_name, phone")
              .in_("user_id", sorted({job["orders"]["customer_id"] for job in jobs})).execute().data)
    customers = {p["user_id"]: {"full_name": p["full_name"], "phone": p["phone"]} for p in people}

    for job in jobs:
        order = job.pop("orders")
        store = stores[order["store_id"]]
        job.update(order_status=order["status"], total_amount=order["total_amount"],
                   store={key: store[key] for key in ("store_id", "name", "phone", "address", "lat", "lng")},
                   customer=customers.get(order["customer_id"]),
                   allowed_changes=allowed_changes("app_delivery", order["status"], "delivery"))
    return jobs
