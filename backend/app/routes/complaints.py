"""Customers report a shop charging a different price from the one Kadai shows."""
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.ai import complaint_note
from app.auth import require_role
from app.db import get_db
from app.services.basket import money

router = APIRouter(prefix="/complaints", tags=["complaints"])

COMPLAINT_FIELDS = ("complaint_id, store_id, product_id, claimed_price, app_price_at_time, "
                    "photo_url, ai_note, status, resolved_at, created_at")


class ComplaintIn(BaseModel):
    product_id: int = Field(gt=0)
    claimed_price: Decimal = Field(gt=0, le=1_000_000, decimal_places=2)  # what the shop charged
    photo_url: str | None = Field(default=None, max_length=500, pattern=r"^https://")  # bill or price tag


@router.post("", status_code=201)
def file_complaint(body: ComplaintIn, user: dict = Depends(require_role("customer")), db=Depends(get_db)):
    """Save a complaint. The listed price is read from the database, not trusted from the app."""
    rows = (db.table("products").select("product_id, store_id, name_raw, price")
            .eq("product_id", body.product_id).execute().data)
    if not rows:
        raise HTTPException(404, "Product not found")
    product = rows[0]

    if money(body.claimed_price) == money(product["price"]):
        raise HTTPException(400, "That is the same as the price on Kadai, so there is nothing to report")

    already = (db.table("complaints").select("complaint_id")
               .eq("customer_id", user["user_id"]).eq("product_id", body.product_id)
               .eq("status", "pending").execute().data)
    if already:
        raise HTTPException(409, "You already have a pending report about this product")

    data = {
        "customer_id": user["user_id"],
        "store_id": product["store_id"],
        "product_id": product["product_id"],
        "claimed_price": str(money(body.claimed_price)),
        "app_price_at_time": str(money(product["price"])),
        "photo_url": body.photo_url,
        "ai_note": complaint_note(product["name_raw"], body.claimed_price, product["price"]),
    }
    return db.table("complaints").insert(data).execute().data[0]


@router.get("/mine")
def my_complaints(user: dict = Depends(require_role("customer")), db=Depends(get_db)):
    """The customer's own reports, newest first."""
    return (db.table("complaints").select(COMPLAINT_FIELDS)
            .eq("customer_id", user["user_id"]).order("created_at", desc=True).execute().data)
