"""Login checks. The frontend sends the Supabase access token as
'Authorization: Bearer <token>'; we ask Supabase who it belongs to and
load their role from profiles."""
from fastapi import Depends, Header, HTTPException
from supabase_auth.errors import AuthRetryableError

from app.db import get_db


def get_current_user(authorization: str | None = Header(default=None), db=Depends(get_db)) -> dict:
    """The logged-in user's profile: {user_id, full_name, phone, role}. 401 if not logged in."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Log in first")
    token = authorization[7:].strip()
    try:
        user = db.auth.get_user(token).user
    except AuthRetryableError:
        raise  # Supabase is unreachable: a 503, not a wrong login
    except Exception:
        user = None
    if user is None:
        raise HTTPException(401, "Login expired or invalid, log in again")

    rows = (db.table("profiles").select("user_id, full_name, phone, role")
            .eq("user_id", user.id).execute().data)
    if not rows:
        raise HTTPException(403, "No profile for this account")
    return rows[0]


def require_role(*roles: str):
    """Dependency that lets only the given roles through, e.g. require_role("shopkeeper")."""
    def check(user: dict = Depends(get_current_user)) -> dict:
        if user["role"] not in roles:
            raise HTTPException(403, f"Only {' or '.join(roles)} accounts can do this")
        return user
    return check


def check_store_owner(db, store_id: int, user: dict) -> None:
    """404 if the store doesn't exist, 403 if the user doesn't own it."""
    rows = db.table("stores").select("owner_id").eq("store_id", store_id).execute().data
    if not rows:
        raise HTTPException(404, "Store not found")
    if rows[0]["owner_id"] != user["user_id"]:
        raise HTTPException(403, "This is not your store")
