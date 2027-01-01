"""Supabase client for the backend.

Uses the service role key, which bypasses row-level security. This key
lives only in backend/.env and must never reach the frontend.
"""
import os
from functools import lru_cache

from supabase import Client, ClientOptions, create_client

QUERY_TIMEOUT_SECONDS = 20  # the default is 120, far too long for someone waiting on a page


@lru_cache
def get_db() -> Client:
    """One shared client. Used as a FastAPI dependency so tests can swap it out."""
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise RuntimeError("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env")
    return create_client(url, key, ClientOptions(postgrest_client_timeout=QUERY_TIMEOUT_SECONDS))
