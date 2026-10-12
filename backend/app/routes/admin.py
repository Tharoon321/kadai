"""Admin: review complaints, see store stats, apply penalties.

Every route here needs role 'admin' in the profiles table.
"""
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import require_role
from app.db import get_db
from app.routes.stores import fetch_stores
from app.services.penalties import describe, penalty_plan, suggested_penalty

ADMIN = require_role("admin")
router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(ADMIN)])


class ComplaintDecision(BaseModel):
    status: Literal["approved", "dismissed"]


class PenaltyIn(BaseModel):
    complaint_id: int | None = Field(default=None, gt=0)
    store_id: int | None = Field(default=None, gt=0)  # needed only without a complaint
    type: Literal["warning", "fine", "suspend", "block"] | None = None  # None = use the suggested tier
    fine_amount: Decimal | None = Field(default=None, gt=0, decimal_places=2)
    suspend_days: int | None = Field(default=None, ge=1, le=90)


# ---------- helpers ----------

def _by_id(rows: list[dict], key: str) -> dict:
    return {row[key]: row for row in rows}


def _complaint_counts(db, store_ids: list[int]) -> dict[int, int]:
    """Approved complaints in the last 90 days, per store, from the store_complaint_stats view."""
    if not store_ids:
        return {}
    rows = (db.table("store_complaint_stats").select("store_id, approved_last_90_days")
            .in_("store_id", store_ids).execute().data)
    return {row["store_id"]: row["approved_last_90_days"] for row in rows}


def complaint_views(db, complaints: list[dict]) -> list[dict]:
    """Complaints with their store, product, customer, penalty and the suggested penalty."""
    if not complaints:
        return []
    store_ids = sorted({c["store_id"] for c in complaints})
    product_ids = sorted({c["product_id"] for c in complaints if c["product_id"]})
    customer_ids = sorted({c["customer_id"] for c in complaints})

    stores = _by_id(db.table("stores").select("store_id, name, status, wallet_balance")
                    .in_("store_id", store_ids).execute().data, "store_id")
    products = _by_id(db.table("products").select("product_id, name_raw, unit, price")
                      .in_("product_id", product_ids).execute().data, "product_id") if product_ids else {}
    customers = _by_id(db.table("profiles").select("user_id, full_name")
                       .in_("user_id", customer_ids).execute().data, "user_id")
    penalties = _by_id(db.table("penalties").select("penalty_id, complaint_id, type, fine_amount, applied_at")
                       .in_("complaint_id", [c["complaint_id"] for c in complaints]).execute().data,
                       "complaint_id")
    counts = _complaint_counts(db, store_ids)

    views = []
    for c in complaints:
        count = counts.get(c["store_id"], 0)
        # A pending complaint is not counted yet; show the tier it would lead to if approved.
        if_approved = count + 1 if c["status"] == "pending" else count
        views.append({
            **c,
            "store": {**stores[c["store_id"]], "approved_last_90_days": count},
            "product": products.get(c["product_id"]),
            "customer": customers.get(c["customer_id"]),
            "penalty": penalties.get(c["complaint_id"]),
            "suggested_penalty": None if c["status"] == "dismissed" else suggested_penalty(if_approved),
        })
    return views


def _load_complaint(db, complaint_id: int) -> dict:
    rows = db.table("complaints").select("*").eq("complaint_id", complaint_id).execute().data
    if not rows:
        raise HTTPException(404, "Complaint not found")
    return rows[0]


# ---------- routes ----------

@router.get("/complaints")
def list_complaints(status: Literal["pending", "approved", "dismissed", "all"] = "pending",
                    db=Depends(get_db)):
    """Complaints, oldest first, with each store's complaint count and suggested penalty."""
    query = db.table("complaints").select("*").order("created_at").limit(200)
    if status != "all":
        query = query.eq("status", status)
    return complaint_views(db, query.execute().data)


@router.put("/complaints/{complaint_id}")
def decide_complaint(complaint_id: int, body: ComplaintDecision,
                     admin: dict = Depends(ADMIN), db=Depends(get_db)):
    """Approve or dismiss a pending complaint. The customer is notified."""
    db.rpc("resolve_complaint", {"p_complaint_id": complaint_id, "p_admin_id": admin["user_id"],
                                 "p_status": body.status}).execute()
    return complaint_views(db, [_load_complaint(db, complaint_id)])[0]


@router.post("/penalties", status_code=201)
def apply_penalty(body: PenaltyIn, admin: dict = Depends(ADMIN), db=Depends(get_db)):
    """Apply the suggested penalty, or another one the admin picks.

    Penalty, store status, wallet deduction and the shop owner's notification
    are saved together by the apply_penalty SQL function.
    """
    store_id = body.store_id
    if body.complaint_id is not None:
        complaint = _load_complaint(db, body.complaint_id)
        if complaint["status"] != "approved":
            raise HTTPException(400, "Approve the complaint before applying a penalty")
        if store_id is not None and store_id != complaint["store_id"]:
            raise HTTPException(400, "That complaint is about a different store")
        store_id = complaint["store_id"]
    if store_id is None:
        raise HTTPException(400, "Send a complaint_id or a store_id")

    suggested = suggested_penalty(_complaint_counts(db, [store_id]).get(store_id, 0))
    penalty_type = body.type or (suggested and suggested["type"])
    if penalty_type is None:
        raise HTTPException(400, "This store has no approved complaints; choose a penalty type")
    try:
        plan = penalty_plan(penalty_type, body.fine_amount, body.suspend_days)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None

    penalty_id = db.rpc("apply_penalty", {
        "p_store_id": store_id,
        "p_complaint_id": body.complaint_id,
        "p_type": plan["type"],
        "p_admin_id": admin["user_id"],
        "p_fine_amount": str(plan["fine_amount"]) if plan["fine_amount"] is not None else None,
        "p_suspend_days": plan["suspend_days"] or 7,
    }).execute().data

    store = fetch_stores(db, store_id=store_id)[0]
    return {
        "penalty_id": penalty_id,
        "applied": {**plan, "label": describe(plan)},
        "suggested": suggested,
        "overridden": suggested is None or plan["type"] != suggested["type"],
        "store": {key: store[key] for key in ("store_id", "name", "status", "suspended_until", "wallet_balance")},
    }


@router.get("/stores")
def store_overview(status: Literal["active", "warned", "suspended", "blocked", "all"] = "all",
                   db=Depends(get_db)):
    """Stores with status, wallet, complaint count and suggested penalty. Most complaints first."""
    stores = [s for s in fetch_stores(db) if status == "all" or s["status"] == status]
    counts = _complaint_counts(db, [s["store_id"] for s in stores])
    rows = [{**{key: s[key] for key in ("store_id", "name", "status", "suspended_until", "wallet_balance",
                                         "is_visible")},
             "approved_last_90_days": counts.get(s["store_id"], 0),
             "suggested_penalty": suggested_penalty(counts.get(s["store_id"], 0))}
            for s in stores]
    return sorted(rows, key=lambda r: (-r["approved_last_90_days"], r["store_id"]))


@router.post("/stores/{store_id}/reinstate")
def reinstate_store(store_id: int, db=Depends(get_db)):
    """Make a warned, suspended or blocked store active again (the unblock button)."""
    db.rpc("reinstate_store", {"p_store_id": store_id}).execute()
    store = fetch_stores(db, store_id=store_id)[0]
    return {key: store[key] for key in ("store_id", "name", "status", "suspended_until", "wallet_balance")}
