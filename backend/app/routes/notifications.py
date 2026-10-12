"""Each user's own notifications. They are written by the database
(order triggers, partner assignment, complaint decisions, penalties)."""
from fastapi import APIRouter, Depends, HTTPException

from app.auth import get_current_user
from app.db import get_db

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("")
def my_notifications(unread_only: bool = False, user: dict = Depends(get_current_user), db=Depends(get_db)):
    """The latest 50 notifications, newest first, and how many are unread."""
    query = (db.table("notifications").select("notif_id, type, message, is_read, created_at")
             .eq("user_id", user["user_id"]).order("created_at", desc=True).limit(50))
    if unread_only:
        query = query.eq("is_read", False)
    unread = (db.table("notifications").select("notif_id", count="exact")
              .eq("user_id", user["user_id"]).eq("is_read", False).limit(1).execute())
    return {"unread": unread.count or 0, "notifications": query.execute().data}


@router.put("/{notif_id}/read")
def mark_read(notif_id: int, user: dict = Depends(get_current_user), db=Depends(get_db)):
    """Mark one of your notifications as read."""
    rows = (db.table("notifications").update({"is_read": True})
            .eq("notif_id", notif_id).eq("user_id", user["user_id"]).execute().data)
    if not rows:
        raise HTTPException(404, "Notification not found")
    return rows[0]


@router.put("/read-all")
def mark_all_read(user: dict = Depends(get_current_user), db=Depends(get_db)):
    """Mark all your notifications as read."""
    rows = (db.table("notifications").update({"is_read": True})
            .eq("user_id", user["user_id"]).eq("is_read", False).execute().data)
    return {"marked_read": len(rows)}
