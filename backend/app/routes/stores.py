"""Stores: public store pages, and create/update for shopkeepers."""
from datetime import time

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import check_store_owner, require_role
from app.db import get_db

router = APIRouter(prefix="/stores", tags=["stores"])

# What anyone can see about a store. Wallet, owner and status stay private.
PUBLIC_FIELDS = ("store_id", "name", "phone", "address", "lat", "lng",
                 "open_time", "close_time", "is_open")


class StoreIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    phone: str = Field(pattern=r"^[0-9]{10}$")
    address: str = Field(min_length=1, max_length=300)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    open_time: time
    close_time: time


class StoreUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    phone: str | None = Field(default=None, pattern=r"^[0-9]{10}$")
    address: str | None = Field(default=None, min_length=1, max_length=300)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    open_time: time | None = None
    close_time: time | None = None


def to_wkt(lat: float, lng: float) -> str:
    """PostGIS point text. Note the order: longitude first."""
    return f"SRID=4326;POINT({lng} {lat})"


def fetch_stores(db, store_id: int | None = None, owner_id: str | None = None) -> list[dict]:
    """Stores with lat/lng and is_open worked out, via the get_stores SQL function."""
    params = {"p_store_id": store_id, "p_owner_id": owner_id}
    return db.rpc("get_stores", params).execute().data or []


@router.get("/mine")
def my_stores(user: dict = Depends(require_role("shopkeeper")), db=Depends(get_db)):
    """All stores owned by the logged-in shopkeeper, including private fields."""
    return fetch_stores(db, owner_id=user["user_id"])


@router.get("/{store_id}")
def get_store(store_id: int, db=Depends(get_db)):
    """Public store details. 404 for suspended or blocked stores."""
    rows = fetch_stores(db, store_id=store_id)
    if not rows or not rows[0]["is_visible"]:
        raise HTTPException(404, "Store not found")
    return {key: rows[0][key] for key in PUBLIC_FIELDS}


@router.get("/{store_id}/products")
def store_products(store_id: int, db=Depends(get_db)):
    """Everything a store lists, including out-of-stock items (quantity 0)."""
    get_store(store_id, db)  # 404 if hidden
    return (db.table("products")
            .select("product_id, name_raw, name_normalized, unit, price, quantity, updated_at")
            .eq("store_id", store_id).order("name_normalized").execute().data)


@router.get("/{store_id}/reports")
def store_reports(store_id: int, user: dict = Depends(require_role("shopkeeper")), db=Depends(get_db)):
    """For the owner: their store's status, wallet, complaints and penalties.

    Complaints don't say which customer reported them.
    """
    check_store_owner(db, store_id, user)
    store = fetch_stores(db, store_id=store_id)[0]
    complaints = (db.table("complaints")
                  .select("complaint_id, product_id, claimed_price, app_price_at_time, ai_note, status, created_at")
                  .eq("store_id", store_id).order("created_at", desc=True).limit(100).execute().data)
    names = {}
    product_ids = sorted({c["product_id"] for c in complaints if c["product_id"]})
    if product_ids:
        rows = db.table("products").select("product_id, name_raw").in_("product_id", product_ids).execute().data
        names = {row["product_id"]: row["name_raw"] for row in rows}
    for complaint in complaints:
        complaint["product_name"] = names.get(complaint["product_id"])
    penalties = (db.table("penalties").select("penalty_id, complaint_id, type, fine_amount, applied_at")
                 .eq("store_id", store_id).order("applied_at", desc=True).execute().data)
    stats = (db.table("store_complaint_stats").select("approved_last_90_days")
             .eq("store_id", store_id).execute().data)
    return {
        "store": {key: store[key] for key in ("store_id", "name", "status", "suspended_until",
                                              "wallet_balance", "is_visible")},
        "approved_last_90_days": stats[0]["approved_last_90_days"] if stats else 0,
        "complaints": complaints,
        "penalties": penalties,
    }


@router.post("", status_code=201)
def create_store(body: StoreIn, user: dict = Depends(require_role("shopkeeper")), db=Depends(get_db)):
    """Create a store owned by the logged-in shopkeeper."""
    data = body.model_dump(mode="json", exclude={"lat", "lng"})
    data["owner_id"] = user["user_id"]
    data["location"] = to_wkt(body.lat, body.lng)
    store_id = db.table("stores").insert(data).execute().data[0]["store_id"]
    return fetch_stores(db, store_id=store_id)[0]


@router.patch("/{store_id}")
def update_store(store_id: int, body: StoreUpdate,
                 user: dict = Depends(require_role("shopkeeper")), db=Depends(get_db)):
    """Change a store's details. Status and wallet are admin-only and can't be set here."""
    check_store_owner(db, store_id, user)
    data = body.model_dump(mode="json", exclude_unset=True, exclude={"lat", "lng"})
    sent = body.model_fields_set
    if ("lat" in sent) != ("lng" in sent) or (("lat" in sent) and (body.lat is None or body.lng is None)):
        raise HTTPException(400, "Send lat and lng together")
    if "lat" in sent:
        data["location"] = to_wkt(body.lat, body.lng)
    if not data:
        raise HTTPException(400, "Nothing to update")
    db.table("stores").update(data).eq("store_id", store_id).execute()
    return fetch_stores(db, store_id=store_id)[0]
