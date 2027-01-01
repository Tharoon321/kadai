"""Basket compare: which nearby shop sells the whole list cheapest."""
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.ai import explain_basket, normalize_query
from app.db import get_db
from app.services.basket import compare_stores, retry_names
from app.services.text import clean_text

router = APIRouter(tags=["basket"])


class BasketLine(BaseModel):
    product_name: str = Field(min_length=1, max_length=100)
    qty: int = Field(default=1, ge=1, le=100)


class BasketIn(BaseModel):
    items: list[BasketLine] = Field(min_length=1, max_length=30)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    radius_km: float = Field(default=5, gt=0, le=50)


@router.post("/basket/compare")
def compare_basket(body: BasketIn, db=Depends(get_db)):
    """Per-store totals and missing items, best store first, plus a short explanation."""
    # Clean all item names at once instead of one LLM call after another.
    with ThreadPoolExecutor(max_workers=8) as pool:
        names = list(pool.map(normalize_query, [line.product_name for line in body.items]))
    if not all(names):
        raise HTTPException(400, "Every basket item needs a name")

    def compare(item_names: list[str]) -> list[dict]:
        params = {"p_items": item_names, "p_lat": body.lat, "p_lng": body.lng,
                  "p_radius_km": body.radius_km, "p_qty": [line.qty for line in body.items]}
        return compare_stores(db.rpc("compare_basket", params).execute().data or [])

    stores = compare(names)
    # If the AI renamed an item into something no shop has, try what the customer typed.
    retry = retry_names(names, [clean_text(line.product_name) for line in body.items], stores)
    if retry:
        names, stores = retry, compare(retry)

    return {
        "items": [{"product_name": line.product_name, "searched_for": name, "qty": line.qty}
                  for line, name in zip(body.items, names, strict=True)],
        "stores": stores,
        "best_store_id": stores[0]["store_id"] if stores else None,
        "explanation": explain_basket(stores),
    }
