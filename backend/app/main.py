"""Kadai API. Run with: uvicorn app.main:app --reload (from the backend folder)."""
import logging
import os

from dotenv import load_dotenv

load_dotenv()  # read backend/.env before anything looks at env vars

from fastapi import Depends, FastAPI, Request  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from postgrest.exceptions import APIError  # noqa: E402

from app.auth import get_current_user  # noqa: E402
from app.routes import (  # noqa: E402
    admin, basket, complaints, delivery, notifications, orders, products, search, stores,
)

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("kadai")

app = FastAPI(title="Kadai API")


def allowed_origins() -> list[str]:
    """The Vite dev server, plus any sites in FRONTEND_ORIGINS (comma-separated, e.g. the Netlify URL)."""
    extra = [origin.strip().rstrip("/") for origin in os.getenv("FRONTEND_ORIGINS", "").split(",")]
    return ["http://localhost:5173", "http://127.0.0.1:5173", *[origin for origin in extra if origin]]


app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins(),
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(search.router)
app.include_router(stores.router)
app.include_router(products.router)
app.include_router(basket.router)
app.include_router(orders.router)
app.include_router(delivery.router)
app.include_router(complaints.router)
app.include_router(admin.router)
app.include_router(notifications.router)


@app.exception_handler(APIError)
def database_error(request: Request, exc: APIError) -> JSONResponse:
    """Turn database errors into clear HTTP errors instead of a 500."""
    code = exc.code or ""
    if code in ("23505", "23503"):         # unique / foreign key violation
        status = 409
    elif code.startswith(("22", "23", "P0")):  # bad value, CHECK failed, or RAISE in a function
        status = 400
    else:
        log.error("Database error %s: %s", code, exc.message)
        return JSONResponse(status_code=500, content={"detail": "Database error"})
    return JSONResponse(status_code=status, content={"detail": exc.message})


@app.get("/health")
def health():
    """Quick check that the server is up."""
    return {"status": "ok"}


@app.get("/me")
def me(user: dict = Depends(get_current_user)):
    """The logged-in user's profile and role. The frontend uses it after login."""
    return user
