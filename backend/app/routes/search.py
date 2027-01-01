"""Product search near the customer."""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query

from app.ai import normalize_query
from app.db import get_db
from app.services.text import clean_text, product_words

router = APIRouter(tags=["search"])


def _search(db, query: str, lat: float, lng: float, radius_km: float, sort_by: str) -> list[dict]:
    params = {"p_query": query, "p_lat": lat, "p_lng": lng,
              "p_radius_km": radius_km, "p_sort_by": sort_by}
    return db.rpc("search_nearby", params).execute().data or []


@router.get("/search")
def search(
    q: str = Query(min_length=1, max_length=100, description="What to search for, any language"),
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
    radius_km: float = Query(default=5, gt=0, le=50),
    sort_by: Literal["distance", "price"] = "distance",
    db=Depends(get_db),
):
    """Products matching q in open-for-business stores near (lat, lng)."""
    # The pack size is dropped before and after cleaning: 'paal packet' -> 'milk packet' -> 'milk'.
    searched_for = product_words(normalize_query(product_words(q)))
    if not searched_for:
        raise HTTPException(400, "Type something to search for")
    results = _search(db, searched_for, lat, lng, radius_km, sort_by)

    # If the cleaned-up name finds nothing, try what the customer typed.
    raw = clean_text(q)
    if not results and raw != searched_for:
        searched_for = raw
        results = _search(db, raw, lat, lng, radius_km, sort_by)

    return {"query": q, "searched_for": searched_for, "count": len(results), "results": results}
