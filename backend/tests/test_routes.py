"""Routes with a fake database and the AI mocked. No network calls."""
import pytest
from fastapi.testclient import TestClient

from app.db import get_db
from app.main import app
from app.routes import search as search_route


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


TOMATO_ROW = {"product_name": "Thakkali (Tomato)", "store_name": "Pasumai Vegetables", "price": 30}


@pytest.fixture
def client():
    yield TestClient(app)
    app.dependency_overrides.clear()


def use_db(fake: FakeDB) -> FakeDB:
    app.dependency_overrides[get_db] = lambda: fake
    return fake


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_search_sends_cleaned_query(client, monkeypatch):
    monkeypatch.setattr(search_route, "normalize_query", lambda q: "tomato")
    db = use_db(FakeDB({"tomato": [TOMATO_ROW]}))

    body = client.get("/search", params={"q": "thakkali", "lat": 12.84, "lng": 80.15,
                                         "sort_by": "price"}).json()

    assert body["searched_for"] == "tomato"
    assert body["count"] == 1
    assert db.rpc_calls == [("search_nearby", {"p_query": "tomato", "p_lat": 12.84, "p_lng": 80.15,
                                               "p_radius_km": 5.0, "p_sort_by": "price"})]


def test_search_retries_with_raw_text(client, monkeypatch):
    monkeypatch.setattr(search_route, "normalize_query", lambda q: "something wrong")
    db = use_db(FakeDB({"thakkali": [TOMATO_ROW]}))

    body = client.get("/search", params={"q": "Thakkali", "lat": 12.84, "lng": 80.15}).json()

    assert body["searched_for"] == "thakkali"
    assert body["count"] == 1
    assert [params["p_query"] for _, params in db.rpc_calls] == ["something wrong", "thakkali"]


@pytest.mark.parametrize("params", [
    {"q": "rice", "lat": 12.84, "lng": 80.15, "sort_by": "rating"},
    {"q": "rice", "lat": 95, "lng": 80.15},
    {"q": "rice", "lat": 12.84, "lng": 80.15, "radius_km": 0},
    {"lat": 12.84, "lng": 80.15},
])
def test_search_rejects_bad_input(client, params):
    use_db(FakeDB({}))
    assert client.get("/search", params=params).status_code == 422


def test_basket_compare_ranks_and_explains(client, monkeypatch):
    from app.routes import basket as basket_route
    monkeypatch.setattr(basket_route, "normalize_query", lambda name: name.lower())
    rows = [
        {"store_id": 4, "store_name": "Uzhavan Fresh Vegetables", "distance_km": 1.93, "is_open": True,
         "items_found": 1, "items_missing": ["eggs"], "basket_total": 56,
         "matched_items": [{"item": "tomato", "product_id": 60, "qty": 2, "unit_price": 28}]},
        {"store_id": 2, "store_name": "Sri Lakshmi Provision Store", "distance_km": 2.39, "is_open": True,
         "items_found": 2, "items_missing": [], "basket_total": 140,
         "matched_items": [{"item": "tomato", "product_id": 39, "qty": 2, "unit_price": 34},
                           {"item": "eggs", "product_id": 30, "qty": 1, "unit_price": 72}]},
    ]
    db = use_db(FakeDB({}, {"compare_basket": rows}))

    body = client.post("/basket/compare", json={
        "items": [{"product_name": "Tomato", "qty": 2}, {"product_name": "Eggs"}],
        "lat": 12.84, "lng": 80.15}).json()

    assert db.rpc_calls[0][1]["p_items"] == ["tomato", "eggs"]
    assert db.rpc_calls[0][1]["p_qty"] == [2, 1]
    assert body["best_store_id"] == 2  # the only shop with both items
    assert [s["store_id"] for s in body["stores"]] == [2, 4]
    assert body["stores"][0]["basket_total"] == 140.0
    assert body["stores"][1]["items_missing"] == ["eggs"]
    # no OpenRouter key in tests, so this is the plain-Python explanation
    assert body["explanation"] == ("Sri Lakshmi Provision Store has all 2 items for Rs 140.00, "
                                   "2.4 km away. No other nearby shop has every item.")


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
    from app.auth import get_current_user
    use_db(FakeDB({}))
    app.dependency_overrides[get_current_user] = lambda: {"user_id": "u1", "full_name": "X",
                                                          "phone": None, "role": role}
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
    from app.auth import get_current_user
    use_db(FakeDB({}))
    app.dependency_overrides[get_current_user] = lambda: {"user_id": "u1", "full_name": "X",
                                                          "phone": None, "role": role}
    assert client.get(path).status_code == 403


def test_allowed_origins_reads_env(monkeypatch):
    from app.main import allowed_origins
    monkeypatch.delenv("FRONTEND_ORIGINS", raising=False)
    assert allowed_origins() == ["http://localhost:5173", "http://127.0.0.1:5173"]
    monkeypatch.setenv("FRONTEND_ORIGINS", " https://kadai.netlify.app/ ,, https://kadai.example ")
    assert allowed_origins()[2:] == ["https://kadai.netlify.app", "https://kadai.example"]


def test_cors_allows_dev_server(client):
    response = client.options("/health", headers={"Origin": "http://localhost:5173",
                                                   "Access-Control-Request-Method": "GET"})
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_me_returns_the_profile(client):
    from app.auth import get_current_user
    use_db(FakeDB({}))
    assert client.get("/me").status_code == 401
    profile = {"user_id": "u1", "full_name": "Priya", "phone": None, "role": "customer"}
    app.dependency_overrides[get_current_user] = lambda: profile
    assert client.get("/me").json() == profile


def test_creating_a_store_needs_login(client):
    use_db(FakeDB({}))
    response = client.post("/stores", json={})
    assert response.status_code == 401
