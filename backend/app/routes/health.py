"""Health checks for Render, the deploy pipeline and uptime monitors."""
import os

from fastapi import APIRouter, Depends

from app.db import get_db

router = APIRouter(prefix="/health", tags=["health"])


@router.get("")
def health():
    """The server is up. Doesn't touch the database, so a database outage never restarts the server.

    `commit` is the deployed git commit (Render sets it); the pipeline waits for it to change.
    """
    return {"status": "ok", "commit": os.getenv("RENDER_GIT_COMMIT")}


@router.get("/ready")
def ready(db=Depends(get_db)):
    """The server is up and can read the database. 503 if it can't, at once: no retries."""
    db.table("stores").select("store_id").limit(1).retry(False).execute()
    return {"status": "ready"}
