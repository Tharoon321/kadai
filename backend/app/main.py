"""Kadai API. Run with: uvicorn app.main:app --reload (from the backend folder)."""
import logging

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.auth import get_current_user
from app.config import allowed_origins
from app.errors import register_error_handlers
from app.routes import (
    admin,
    basket,
    complaints,
    delivery,
    health,
    insights,
    notifications,
    online,
    orders,
    products,
    search,
    stores,
)

logging.basicConfig(level=logging.INFO)

app = FastAPI(
    title="Kadai API",
    version="1.0.0",
    description="Hyperlocal shop finder for Chennai: search, basket compare with online apps, orders, "
                "delivery and price reports.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins(),
    allow_methods=["*"],
    allow_headers=["*"],
)
register_error_handlers(app)

for module in (health, search, stores, products, basket, online, orders, delivery,
               complaints, admin, notifications, insights):
    app.include_router(module.router)


@app.get("/me", tags=["account"])
def me(user: dict = Depends(get_current_user)):
    """The logged-in user's profile and role. The frontend uses it after login."""
    return user
