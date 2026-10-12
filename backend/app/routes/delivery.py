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
    """Whether this partner is on duty and has shared a location."""
    rows = (db.table("delivery_partners").select("is_available, location")
            .eq("partner_id", user["user_id"]).execute().data)
    if not rows:
        raise HTTPException(404, "No delivery partner record for this account")
    return {"partner_id": user["user_id"], "is_available": rows[0]["is_available"],
            "has_location": rows[0]["location"] is not None}


@router.get("/jobs")
def my_jobs(user: dict = Depends(require_role("delivery")), db=Depends(get_db)):
    """This partner's deliveries, newest first, with the shop to collect from and the customer."""
    jobs = (db.table("deliveries")
            .select("order_id, status, assigned_at, picked_up_at, delivered_at, "
                    "orders(status, total_amount, store_id, customer_id)")
            .eq("partner_id", user["user_id"]).order("assigned_at", desc=True).execute().data)

    stores: dict[int, dict] = {}
    for job in jobs:
        order = job.pop("orders")
        store_id = order["store_id"]
        if store_id not in stores:
            found = fetch_stores(db, store_id=store_id)
            stores[store_id] = {key: found[0][key] for key in ("store_id", "name", "phone", "address", "lat", "lng")}
        customer = (db.table("profiles").select("full_name, phone")
                    .eq("user_id", order["customer_id"]).execute().data)
        job.update(order_status=order["status"], total_amount=order["total_amount"],
                   store=stores[store_id], customer=customer[0] if customer else None,
                   allowed_changes=allowed_changes("app_delivery", order["status"], "delivery"))
    return jobs
