"""Customers add the prices they see in online apps."""
from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.auth import require_role
from app.db import get_db
from app.services.basket import money
from app.services.text import UNIT_PATTERN

router = APIRouter(prefix="/online", tags=["online apps"])


class OnlinePriceIn(BaseModel):
    platform_id: int = Field(gt=0)
    name: str = Field(min_length=1, max_length=80, pattern=r"\S")  # the clean name from the comparison
    unit: str = Field(max_length=20, pattern=UNIT_PATTERN)
    price: Decimal = Field(gt=0, le=1_000_000, decimal_places=2)


@router.post("/prices", status_code=201)
def add_price(body: OnlinePriceIn, user: dict = Depends(require_role("customer")), db=Depends(get_db)):
    """Save a price. It is used for 7 days, for everybody."""
    params = {"p_platform_id": body.platform_id, "p_name": body.name, "p_unit": body.unit,
              "p_price": str(money(body.price)), "p_user": user["user_id"]}
    return {"price_id": db.rpc("report_online_price", params).execute().data}
