"""Products: shopkeepers add, change and remove what their store sells."""
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Response
from postgrest.exceptions import APIError
from pydantic import BaseModel, Field

from app.ai import normalize_query, parse_shopkeeper_input
from app.auth import check_store_owner, require_role
from app.db import get_db
from app.services.text import clean_text

router = APIRouter(tags=["products"])

UNIT_PATTERN = r"^[0-9]+(\.[0-9]+)? (kg|g|l|ml|pc|pack|strip|dozen|m)$"  # same as the DB CHECK


class ParseIn(BaseModel):
    text: str = Field(min_length=1, max_length=300)


class ProductIn(BaseModel):
    name_raw: str = Field(min_length=1, max_length=100)
    name_normalized: str | None = Field(default=None, max_length=100)  # worked out if not sent
    unit: str = Field(pattern=UNIT_PATTERN)
    price: Decimal = Field(gt=0, le=1_000_000, decimal_places=2)
    quantity: int = Field(ge=0)


class ProductUpdate(BaseModel):
    name_raw: str | None = Field(default=None, min_length=1, max_length=100)
    unit: str | None = Field(default=None, pattern=UNIT_PATTERN)
    price: Decimal | None = Field(default=None, gt=0, le=1_000_000, decimal_places=2)
    quantity: int | None = Field(default=None, ge=0)


def _normalized_name(name_raw: str, given: str | None = None) -> str:
    name = clean_text(given) if given else normalize_query(name_raw)
    if not name:
        raise HTTPException(400, "Product name is empty")
    return name


def _owned_product(db, product_id: int, user: dict) -> dict:
    """The product row, after checking the user owns its store."""
    rows = db.table("products").select("product_id, store_id").eq("product_id", product_id).execute().data
    if not rows:
        raise HTTPException(404, "Product not found")
    check_store_owner(db, rows[0]["store_id"], user)
    return rows[0]


@router.post("/products/parse")
def parse_listing(body: ParseIn, user: dict = Depends(require_role("shopkeeper"))):
    """Turn a message like 'ponni rice 5kg 280rs 10 bags' into form fields to check."""
    return parse_shopkeeper_input(body.text)


@router.post("/stores/{store_id}/products", status_code=201)
def add_product(store_id: int, body: ProductIn,
                user: dict = Depends(require_role("shopkeeper")), db=Depends(get_db)):
    """Add a product to the shopkeeper's own store."""
    check_store_owner(db, store_id, user)
    data = body.model_dump(mode="json")
    data["store_id"] = store_id
    data["name_normalized"] = _normalized_name(body.name_raw, body.name_normalized)
    return db.table("products").insert(data).execute().data[0]


@router.patch("/products/{product_id}")
def update_product(product_id: int, body: ProductUpdate,
                   user: dict = Depends(require_role("shopkeeper")), db=Depends(get_db)):
    """Change price, stock, name or unit. A price change is logged by a database trigger."""
    _owned_product(db, product_id, user)
    data = body.model_dump(mode="json", exclude_unset=True, exclude_none=True)
    if not data:
        raise HTTPException(400, "Nothing to update")
    if "name_raw" in data:
        data["name_normalized"] = _normalized_name(data["name_raw"])
    return db.table("products").update(data).eq("product_id", product_id).execute().data[0]


@router.delete("/products/{product_id}", status_code=204)
def delete_product(product_id: int, user: dict = Depends(require_role("shopkeeper")), db=Depends(get_db)):
    """Remove a product. Products that are in past orders can't be removed."""
    _owned_product(db, product_id, user)
    try:
        db.table("products").delete().eq("product_id", product_id).execute()
    except APIError as exc:
        if exc.code == "23503":  # still referenced by order_items
            raise HTTPException(409, "This product is in past orders. Set its quantity to 0 instead.") from None
        raise
    return Response(status_code=204)


@router.get("/products/{product_id}/price-history")
def price_history(product_id: int, db=Depends(get_db)):
    """Past prices of a product, newest first."""
    return (db.table("price_history").select("old_price, new_price, changed_at")
            .eq("product_id", product_id).order("changed_at", desc=True).execute().data)
