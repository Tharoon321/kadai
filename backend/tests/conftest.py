"""Shared test helpers. No test talks to Supabase or OpenRouter."""
import httpx
import pytest

from app import ai


class FakeLLMResponse:
    """Looks like an httpx response from OpenRouter."""

    def __init__(self, content: str, status: int = 200):
        self.content = content
        self.status = status

    def raise_for_status(self) -> None:
        if self.status >= 400:
            request = httpx.Request("POST", ai.OPENROUTER_URL)
            raise httpx.HTTPStatusError("error", request=request,
                                        response=httpx.Response(self.status, request=request))

    def json(self) -> dict:
        return {"choices": [{"message": {"content": self.content}}]}


@pytest.fixture(autouse=True)
def no_real_openrouter(monkeypatch):
    """Even if backend/.env has a real key, tests never call OpenRouter."""
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    ai._known_names.clear()


@pytest.fixture
def llm(monkeypatch):
    """Fake OpenRouter. Set llm["reply"], llm["status"] or llm["error"] in a test.

    Every call's keyword arguments are kept in llm["calls"].
    """
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setenv("OPENROUTER_MODEL", "test-model")
    state = {"reply": "", "status": 200, "error": None, "calls": []}

    def fake_post(url, **kwargs):
        state["calls"].append(kwargs)
        if state["error"] is not None:
            raise state["error"]
        return FakeLLMResponse(state["reply"], state["status"])

    monkeypatch.setattr(ai.httpx, "post", fake_post)
    return state
