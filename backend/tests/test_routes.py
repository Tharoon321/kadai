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
    """Answers search_nearby RPCs from a dict of query -> rows, and records calls."""

    def __init__(self, rows_by_query: dict):
        self.rows_by_query = rows_by_query
        self.rpc_calls = []

    def rpc(self, name, params):
        self.rpc_calls.append((name, params))
        return FakeResult(self.rows_by_query.get(params["p_query"], []))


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


def test_creating_a_store_needs_login(client):
    use_db(FakeDB({}))
    response = client.post("/stores", json={})
    assert response.status_code == 401
