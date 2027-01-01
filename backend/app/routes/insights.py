"""Public platform figures for the Insights dashboard."""
import time

from fastapi import APIRouter, Depends

from app.db import get_db

router = APIRouter(prefix="/insights", tags=["insights"])

CACHE_SECONDS = 30
_cache: dict = {"at": 0.0, "data": None}


@router.get("")
def insights(db=Depends(get_db)):
    """Totals, shops with their positions, and the widest price gaps.

    The endpoint is public, so the result is kept for 30 seconds to spare the database.
    """
    now = time.monotonic()
    if _cache["data"] is None or now - _cache["at"] > CACHE_SECONDS:
        _cache["data"] = db.rpc("platform_insights", {}).execute().data
        _cache["at"] = now
    return _cache["data"]
