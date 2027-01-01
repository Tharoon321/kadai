"""Turns database and connection failures into clear HTTP responses."""
import logging

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from postgrest.exceptions import APIError
from supabase_auth.errors import AuthRetryableError

log = logging.getLogger("kadai")

# What to say when a UNIQUE rule is broken, by constraint name.
ALREADY_EXISTS = {
    "products_store_name_unit_key": "This shop already lists that product in that pack size. "
                                    "Change its price or stock instead.",
    "stores_name_address_key": "A shop with this name and address already exists.",
    "penalties_complaint_key": "This complaint already has a penalty.",
}

DATABASE_DOWN = "The database is not reachable right now. Please try again in a few minutes."


def _database_error(request: Request, exc: APIError) -> JSONResponse:
    """A query that Postgres rejected."""
    code = exc.code or ""
    message = exc.message or ""
    if code in ("23505", "23503", "23001"):    # unique / foreign key violation
        status = 409
        message = next((text for name, text in ALREADY_EXISTS.items() if name in message),
                       "That already exists." if code == "23505" else "Other records still use this.")
    elif code.startswith("P0"):                # RAISE in our SQL functions: written for people
        status = 400
    elif code.startswith(("22", "23")):        # value out of range, or a CHECK failed
        log.warning("Rejected value %s: %s", code, message)
        status = 400
        message = "Some details are not valid. Check them and try again."
    else:
        log.error("Database error %s: %s", code, exc.message)
        return JSONResponse(status_code=500, content={"detail": "Database error"})
    return JSONResponse(status_code=status, content={"detail": message})


def _database_down(request: Request, exc: Exception) -> JSONResponse:
    """Supabase didn't answer, e.g. a free project paused after a week without use."""
    log.error("Database unreachable: %s", exc)
    return JSONResponse(status_code=503, content={"detail": DATABASE_DOWN})


def _invalid_input(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Which fields are wrong, without repeating the input: a value like NaN can't be sent back as JSON."""
    detail = [{"type": e["type"], "loc": e["loc"], "msg": e["msg"]} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": detail})


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, _invalid_input)
    app.add_exception_handler(APIError, _database_error)
    app.add_exception_handler(httpx.RequestError, _database_down)
    app.add_exception_handler(AuthRetryableError, _database_down)
