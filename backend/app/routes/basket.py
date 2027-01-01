"""Basket compare: the best way to buy a shopping list from nearby shops and online apps."""
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.ai import explain_plans, normalize_query
from app.db import get_db
from app.services.basket import compare_places, compared_sizes, retry_names
from app.services.plan import best_plans
from app.services.text import UNIT_PATTERN, split_size

router = APIRouter(tags=["basket"])


class BasketLine(BaseModel):
    product_name: str = Field(min_length=1, max_length=100)
    qty: int = Field(default=1, ge=1, le=100)
    unit: str | None = Field(default=None, max_length=20, pattern=UNIT_PATTERN)  # pack size; None = any


class BasketIn(BaseModel):
    items: list[BasketLine] = Field(min_length=1, max_length=30)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    radius_km: float = Field(default=5, gt=0, le=50)


@router.post("/basket/compare")
def compare_basket(body: BasketIn, db=Depends(get_db)):
    """Every place with its total, the best plan (one place or a split) and a short explanation."""
    # 'milk 500ml' is milk in a 500 ml pack, unless another size was chosen.
    typed, sizes = zip(*[split_size(line.product_name) for line in body.items], strict=True)
    units = [line.unit or size for line, size in zip(body.items, sizes, strict=True)]
    # Clean all item names at once instead of one LLM call after another.
    with ThreadPoolExecutor(max_workers=8) as pool:
        names = list(pool.map(normalize_query, typed))
    if not all(names):
        raise HTTPException(400, "Every basket item needs a name")

    def compare(item_names: list[str]) -> list[dict]:
        params = {"p_items": item_names, "p_lat": body.lat, "p_lng": body.lng, "p_radius_km": body.radius_km,
                  "p_qty": [line.qty for line in body.items], "p_units": units}
        return compare_places(db.rpc("compare_basket", params).execute().data or [])

    places = compare(names)
    # If the AI renamed an item into something nobody has, try what the customer typed.
    retry = retry_names(names, list(typed), places)
    if retry:
        names, places = retry, compare(retry)

    plans = best_plans(places, names)
    compared = compared_sizes(places, len(names))
    return {
        "items": [{"product_name": line.product_name, "searched_for": name, "qty": line.qty, "unit": size}
                  for line, name, size in zip(body.items, names, compared, strict=True)],
        "places": places,
        "plan": plans["best"],
        "single": plans["single"],
        "saving": plans["saving"],
        "notes": plans["notes"],
        "explanation": explain_plans(plans, places),
    }
