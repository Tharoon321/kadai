"""Routes with a fake database and the AI mocked. No network calls."""
import re

import httpx
import pytest
from fastapi.testclient import TestClient
from postgrest.exceptions import APIError
from supabase_auth.errors import AuthRetryableError

from app.auth import get_current_user
from app.config import allowed_origins
from app.db import get_db
from app.main import app
from app.routes import basket as basket_route
from app.routes import insights as insights_route
from app.routes import search as search_route
from app.services.text import UNIT_PATTERN


class FakeResult:
    def __init__(self, data):
        self.data = data

    def execute(self):
        return self


class FakeDB:
    """Answers search_nearby from a dict of query -> rows, other RPCs from `rpc_rows`.

    Records every call.
    """

    def __init__(self, rows_by_query: dict, rpc_rows: dict | None = None):
        self.rows_by_query = rows_by_query
        self.rpc_rows = rpc_rows or {}
        self.rpc_calls = []

    def rpc(self, name, params):
        self.rpc_calls.append((name, params))
        if name == "search_nearby":
            return FakeResult(self.rows_by_query.get(params["p_query"], []))
        return FakeResult(self.rpc_rows.get(name, []))


TOMATO_ROW = {"product_name": "Thakaali (Tomato)", "store_name": "Pasumai Vegetables", "price": 30}


@pytest.fixture
def client():
    insights_route._cache.update(at=0.0, data=None)
    yield TestClient(app)
    app.dependency_overrides.clear()


def use_db(fake: FakeDB) -> FakeDB:
    app.dependency_overrides[get_db] = lambda: fake
    return fake


def as_user(role: str, user_id: str = "u1"):
    app.dependency_overrides[get_current_user] = lambda: {"user_id": user_id, "full_name": "X",
                                                          "phone": None, "role": role}


def test_health(client, monkeypatch):
    monkeypatch.setenv("RENDER_GIT_COMMIT", "abc123")
    assert client.get("/health").json() == {"status": "ok", "commit": "abc123"}


def test_search_sends_cleaned_query(client, monkeypatch):
    monkeypatch.setattr(search_route, "normalize_query", lambda q: "tomato")
    db = use_db(FakeDB({"tomato": [TOMATO_ROW]}))

    body = client.get("/search", params={"q": "thakaali", "lat": 12.84, "lng": 80.15,
                                         "sort_by": "price"}).json()

    assert body["searched_for"] == "tomato"
    assert body["count"] == 1
    assert db.rpc_calls == [("search_nearby", {"p_query": "tomato", "p_lat": 12.84, "p_lng": 80.15,
                                               "p_radius_km": 5.0, "p_sort_by": "price"})]


def test_search_ignores_the_pack_size(client, monkeypatch):
    """The size is dropped from what is typed and from what the AI answers."""
    monkeypatch.setattr(search_route, "normalize_query", {"milk": "milk", "paal paakit": "milk packet"}.get)
    use_db(FakeDB({"milk": [{"product_name": "Toned Milk"}]}))
    for typed in ("Milk 500ml", "milk packet", "paal paakit"):
        body = client.get("/search", params={"q": typed, "lat": 12.84, "lng": 80.15}).json()
        assert (body["searched_for"], body["count"]) == ("milk", 1)


def test_search_retries_with_raw_text(client, monkeypatch):
    monkeypatch.setattr(search_route, "normalize_query", lambda q: "something wrong")
    db = use_db(FakeDB({"thakaali": [TOMATO_ROW]}))

    body = client.get("/search", params={"q": "Thakaali", "lat": 12.84, "lng": 80.15}).json()

    assert body["searched_for"] == "thakaali"
    assert body["count"] == 1
    assert [params["p_query"] for _, params in db.rpc_calls] == ["something wrong", "thakaali"]


@pytest.mark.parametrize("params", [
    {"q": "rice", "lat": 12.84, "lng": 80.15, "sort_by": "rating"},
    {"q": "rice", "lat": 95, "lng": 80.15},
    {"q": "rice", "lat": 12.84, "lng": 80.15, "radius_km": 0},
    {"lat": 12.84, "lng": 80.15},
])
def test_search_rejects_bad_input(client, params):
    use_db(FakeDB({}))
    assert client.get("/search", params=params).status_code == 422


def basket_row(kind, seller_id, name, lines, missing=(), **fees):
    """A compare_basket row. lines: (position, item, packs, price)."""
    return {"seller_type": kind, "seller_id": seller_id, "seller_name": name, "is_open": True,
            "distance_km": 2.39 if kind == "shop" else None, "eta_minutes": None if kind == "shop" else 10,
            "search_url": None if kind == "shop" else "https://app.test/?q={q}",
            "delivery_fee": 0, "free_delivery_above": None, "handling_fee": 0, "min_order": 0,
            "items_missing": list(missing), **fees,
            "matched_items": [{"pos": pos, "item": item, "wanted_unit": "1 kg", "product_id": pos,
                               "product_name": item, "name": item, "unit": "1 kg", "qty": qty, "unit_price": price}
                              for pos, item, qty, price in lines]}


def test_basket_compare_plans_across_shops_and_apps(client, monkeypatch):
    monkeypatch.setattr(basket_route, "normalize_query", lambda name: name.lower())
    db = use_db(FakeDB({}, {"compare_basket": [
        basket_row("shop", 2, "Lakshmi Store", [(1, "tomato", 2, 34), (2, "eggs", 1, 172)]),
        basket_row("online", 1, "Zepto", [(2, "eggs", 1, 95)], ["tomato"], delivery_fee=30, handling_fee=8),
    ]}))

    body = client.post("/basket/compare", json={
        "items": [{"product_name": "Tomato", "qty": 2, "unit": "1 kg"}, {"product_name": "Eggs"}],
        "lat": 12.84, "lng": 80.15}).json()

    params = db.rpc_calls[0][1]
    assert (params["p_items"], params["p_qty"], params["p_units"]) == (["tomato", "eggs"], [2, 1], ["1 kg", None])
    assert [p["key"] for p in body["places"]] == ["shop-2", "online-1"]
    assert [s["key"] for s in body["plan"]["stops"]] == ["shop-2", "online-1"]
    assert (body["plan"]["total"], body["plan"]["fees"]) == (201.0, 38.0)
    assert (body["single"]["total"], body["saving"]) == (240.0, 39.0)
    assert [i["unit"] for i in body["items"]] == ["1 kg", "1 kg"]
    # no OpenRouter key in tests, so this is the plain-Python explanation
    assert body["explanation"] == ("Buy tomato from Lakshmi Store (2.4 km), then eggs from Zepto. "
                                   "You pay Rs 201.00 in all. "
                                   "That is Rs 39.00 less than buying everything from Lakshmi Store.")


def test_basket_compare_when_nobody_has_anything(client, monkeypatch):
    monkeypatch.setattr(basket_route, "normalize_query", lambda name: name)
    use_db(FakeDB({}))
    body = client.post("/basket/compare", json={"items": [{"product_name": "saffron"}], "lat": 12, "lng": 80}).json()
    assert (body["places"], body["plan"], body["items"][0]["unit"]) == ([], None, None)


@pytest.mark.parametrize("unit", ["0 kg", "half kilo", "1kg", "-1 kg"])
def test_basket_compare_rejects_bad_pack_sizes(client, unit):
    use_db(FakeDB({}))
    body = {"items": [{"product_name": "rice", "unit": unit}], "lat": 12.84, "lng": 80.15}
    assert client.post("/basket/compare", json=body).status_code == 422


ONLINE_PRICE = {"platform_id": 2, "name": "tomato", "unit": "500 g", "price": 21.5}


def test_customer_adds_an_online_price(client):
    db = use_db(FakeDB({}, {"report_online_price": 77}))
    assert client.post("/online/prices", json=ONLINE_PRICE).status_code == 401
    as_user("shopkeeper")
    assert client.post("/online/prices", json=ONLINE_PRICE).status_code == 403
    as_user("customer")
    response = client.post("/online/prices", json=ONLINE_PRICE)
    assert (response.status_code, response.json()) == (201, {"price_id": 77})
    assert db.rpc_calls[0][1] == {"p_platform_id": 2, "p_name": "tomato", "p_unit": "500 g",
                                  "p_price": "21.50", "p_user": "u1"}


@pytest.mark.parametrize("change", [{"price": 0}, {"price": -5}, {"unit": "500"}, {"name": " "}, {"platform_id": 0}])
def test_online_price_rejects_bad_input(client, change):
    use_db(FakeDB({}))
    as_user("customer")
    assert client.post("/online/prices", json={**ONLINE_PRICE, **change}).status_code == 422


def test_basket_compare_rejects_empty_basket(client):
    use_db(FakeDB({}))
    response = client.post("/basket/compare", json={"items": [], "lat": 12.84, "lng": 80.15})
    assert response.status_code == 422


@pytest.mark.parametrize("method, path", [
    ("POST", "/orders"), ("GET", "/orders/mine"), ("PUT", "/orders/1/status"), ("PUT", "/delivery/me"),
])
def test_order_and_delivery_routes_need_login(client, method, path):
    use_db(FakeDB({}))
    assert client.request(method, path, json={}).status_code == 401


@pytest.mark.parametrize("role", ["customer", "shopkeeper", "delivery"])
@pytest.mark.parametrize("method, path", [
    ("GET", "/admin/complaints"), ("PUT", "/admin/complaints/1"),
    ("POST", "/admin/penalties"), ("GET", "/admin/stores"), ("POST", "/admin/stores/1/reinstate"),
])
def test_admin_routes_refuse_other_roles(client, role, method, path):
    use_db(FakeDB({}))
    as_user(role)
    response = client.request(method, path, json={"status": "approved"})
    assert response.status_code == 403


def test_admin_routes_need_login(client):
    use_db(FakeDB({}))
    assert client.get("/admin/complaints").status_code == 401


@pytest.mark.parametrize("role, path", [
    ("customer", "/stores/1/reports"), ("delivery", "/stores/1/reports"),
    ("customer", "/delivery/me"), ("shopkeeper", "/delivery/jobs"),
])
def test_role_pages_refuse_other_roles(client, role, path):
    use_db(FakeDB({}))
    as_user(role)
    assert client.get(path).status_code == 403


def test_allowed_origins_reads_env(monkeypatch):
    monkeypatch.delenv("FRONTEND_ORIGINS", raising=False)
    assert allowed_origins() == ["http://localhost:5173", "http://127.0.0.1:5173"]
    monkeypatch.setenv("FRONTEND_ORIGINS", " https://kadai-web.onrender.com/ ,, https://kadai.example ")
    assert allowed_origins()[2:] == ["https://kadai-web.onrender.com", "https://kadai.example"]


def test_cors_allows_dev_server(client):
    response = client.options("/health", headers={"Origin": "http://localhost:5173",
                                                   "Access-Control-Request-Method": "GET"})
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_delivery_me_returns_saved_location(client):
    db = use_db(FakeDB({}, {"get_partner": [{"partner_id": "p1", "is_available": True,
                                             "lat": 12.84, "lng": 80.155}]}))
    as_user("delivery", "p1")
    assert client.get("/delivery/me").json() == {"partner_id": "p1", "is_available": True,
                                                 "has_location": True, "lat": 12.84, "lng": 80.155}
    assert db.rpc_calls == [("get_partner", {"p_partner_id": "p1"})]


def test_delivery_me_without_location(client):
    use_db(FakeDB({}, {"get_partner": [{"partner_id": "p1", "is_available": False, "lat": None, "lng": None}]}))
    as_user("delivery", "p1")
    body = client.get("/delivery/me").json()
    assert body["has_location"] is False and body["lat"] is None


def test_me_returns_the_profile(client):
    use_db(FakeDB({}))
    assert client.get("/me").status_code == 401
    profile = {"user_id": "u1", "full_name": "Priya", "phone": None, "role": "customer"}
    app.dependency_overrides[get_current_user] = lambda: profile
    assert client.get("/me").json() == profile


def test_creating_a_store_needs_login(client):
    use_db(FakeDB({}))
    response = client.post("/stores", json={})
    assert response.status_code == 401


# ---------- health, insights and outages ----------

class BrokenDB:
    """A database that can't be reached, like a paused Supabase project."""

    def __init__(self, error: Exception):
        self.error = error

    def rpc(self, name, params):
        raise self.error

    def table(self, name):
        raise self.error


@pytest.mark.parametrize("path", ["/health/ready", "/insights", "/stores/1"])
def test_unreachable_database_gives_503(client, path):
    use_db(BrokenDB(httpx.ConnectError("getaddrinfo failed")))
    response = client.get(path)
    assert response.status_code == 503
    assert "not reachable" in response.json()["detail"]


def test_health_works_without_a_database(client):
    use_db(BrokenDB(httpx.ConnectError("getaddrinfo failed")))
    assert client.get("/health").status_code == 200


def test_login_check_during_an_outage_is_503_not_401(client):
    class Auth:
        def get_user(self, token):
            raise AuthRetryableError("unreachable", 503)

    db = FakeDB({})
    db.auth = Auth()
    use_db(db)
    assert client.get("/me", headers={"Authorization": "Bearer token"}).status_code == 503


def test_insights_are_public_and_cached(client):
    data = {"totals": {"stores": 10}, "stores": [], "price_gaps": []}
    db = use_db(FakeDB({}, {"platform_insights": data}))
    assert client.get("/insights").json() == data
    assert client.get("/insights").json() == data
    assert len(db.rpc_calls) == 1


# ---------- queries per request ----------

class FakeTable:
    """Accepts any chain of filters and answers with fixed rows."""

    def __init__(self, rows):
        self.result = FakeResult(rows)
        self.result.count = len(rows)

    def __getattr__(self, name):
        return lambda *args, **kwargs: self

    def execute(self):
        return self.result


class TableDB(FakeDB):
    """FakeDB with tables. Records which tables were read."""

    def __init__(self, tables: dict, rpc_rows: dict | None = None):
        super().__init__({}, rpc_rows)
        self.tables = tables
        self.reads = []

    def table(self, name):
        self.reads.append(name)
        return FakeTable(self.tables[name])


def test_notification_count_alone_skips_the_list(client):
    db = use_db(TableDB({"notifications": [{"notif_id": 1}]}))
    as_user("customer")
    assert client.get("/notifications", params={"limit": 0}).json() == {"unread": 1, "notifications": []}
    assert db.reads == ["notifications"]


def test_delivery_jobs_load_customers_and_shops_once(client):
    def job(order_id):
        return {"order_id": order_id, "status": "delivered", "assigned_at": None, "picked_up_at": None,
                "delivered_at": None, "orders": {"status": "delivered", "total_amount": 50,
                                                 "store_id": 2, "customer_id": "c1"}}

    store = {"store_id": 2, "name": "Sri Lakshmi", "phone": "9", "address": "A", "lat": 1.0, "lng": 2.0,
             "wallet_balance": 100}
    db = use_db(TableDB({"deliveries": [job(1), job(2), job(3)],
                         "profiles": [{"user_id": "c1", "full_name": "Priya", "phone": "9000000402"}]},
                        {"get_stores": [store]}))
    as_user("delivery", "p1")

    jobs = client.get("/delivery/jobs").json()

    assert [j["customer"]["full_name"] for j in jobs] == ["Priya"] * 3
    assert "wallet_balance" not in jobs[0]["store"]
    assert db.reads == ["deliveries", "profiles"]
    assert len(db.rpc_calls) == 1


def test_an_order_is_hidden_from_other_shopkeepers(client):
    order = {"order_id": 7, "customer_id": "c1", "store_id": 2, "total_amount": 50, "status": "placed",
             "delivery_mode": "pickup", "pickup_code": "1234", "created_at": "2027-01-01"}
    store = {"store_id": 2, "name": "Sri Lakshmi", "phone": "9", "address": "A", "owner_id": "owner"}
    db = use_db(TableDB({"orders": [order], "stores": [store], "order_items": [],
                         "profiles": [{"full_name": "Priya", "phone": None}]}))
    as_user("shopkeeper", "someone-else")
    assert client.get("/orders/7").status_code == 404

    db.reads.clear()
    as_user("shopkeeper", "owner")
    body = client.get("/orders/7").json()
    assert body["store"]["name"] == "Sri Lakshmi"
    assert "pickup_code" not in body  # only the customer sees it
    assert db.reads.count("stores") == 1


# ---------- bad input ----------

@pytest.mark.parametrize("price", ["NaN", "Infinity", "1e999", "-5", "0"])
def test_impossible_prices_are_a_clear_422(client, price):
    use_db(TableDB({}))
    as_user("customer")
    response = client.post("/complaints", content=f'{{"product_id": 1, "claimed_price": {price}}}',
                           headers={"Content-Type": "application/json"})
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "claimed_price"]


@pytest.mark.parametrize("unit, accepted", [("1 kg", True), ("0.5 l", True), ("10 pc", True), ("1.0 kg", True),
                                            ("0 kg", False), ("0.0 kg", False), ("2 litres", False)])
def test_pack_size_must_be_above_zero(unit, accepted):
    assert bool(re.match(UNIT_PATTERN, unit)) is accepted


@pytest.mark.parametrize("code, message, status, detail", [
    ("23505", 'duplicate key value violates unique constraint "products_store_name_unit_key"', 409, "already lists"),
    ("23505", 'duplicate key value violates unique constraint "other_key"', 409, "already exists"),
    ("23514", 'new row violates check constraint "x"', 400, "not valid"),
    ("P0001", "store 3 is closed now", 400, "store 3 is closed now"),
])
def test_database_errors_are_readable(client, code, message, status, detail):
    class Rejecting(FakeDB):
        def rpc(self, name, params):
            raise APIError({"code": code, "message": message, "details": None, "hint": None})

    use_db(Rejecting({}))
    response = client.get("/search", params={"q": "tomato", "lat": 12.84, "lng": 80.15})
    assert response.status_code == status
    assert detail in response.json()["detail"]
    assert "constraint" not in response.json()["detail"]


def test_a_size_typed_with_the_name_is_used_as_the_pack_size(client, monkeypatch):
    monkeypatch.setattr(basket_route, "normalize_query", lambda name: name)
    db = use_db(FakeDB({}))
    items = [{"product_name": "Milk 500ml"}, {"product_name": "sugar 1 kg", "unit": "500 g"}]
    client.post("/basket/compare", json={"items": items, "lat": 12, "lng": 80})
    params = db.rpc_calls[0][1]
    assert (params["p_items"], params["p_units"]) == (["milk", "sugar"], ["500 ml", "500 g"])
