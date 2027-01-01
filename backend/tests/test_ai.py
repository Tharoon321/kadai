"""ai.py with OpenRouter mocked: good replies, bad replies, timeouts, no key."""
from decimal import Decimal

import httpx
import pytest

from app import ai

STOP = {"name": "Sri Lakshmi Provision Store", "type": "shop", "distance_km": 2.39, "total": Decimal("173.00"),
        "lines": [{"item": "tomato"}, {"item": "eggs"}]}
ONE_PLACE = {"stops": [STOP], "total": Decimal("173.00"), "fees": Decimal("0.00"), "items_missing": []}
PLANS = {"best": ONE_PLACE, "single": ONE_PLACE, "saving": None}
PLAN_FALLBACK = ("Buy everything from Sri Lakshmi Provision Store (2.4 km) for Rs 173.00. "
                 "Splitting the list would not save enough to be worth it.")


# ---------- normalize_query ----------

def test_normalize_uses_llm_reply(llm):
    llm["reply"] = "Tomato."
    assert ai.normalize_query("thakaali") == "tomato"
    assert llm["calls"][0]["timeout"] == ai.TIMEOUT_SECONDS


def test_request_turns_reasoning_off_and_sends_one_model(llm):
    llm["reply"] = "tomato"
    ai.normalize_query("thakaali")
    payload = llm["calls"][0]["json"]
    assert payload["model"] == "test-model"
    assert payload["reasoning"] == {"enabled": False}
    assert "models" not in payload


def test_several_models_become_a_fallback_list(llm, monkeypatch):
    monkeypatch.setenv("OPENROUTER_MODEL", " busy/model:free , backup/model:free ,")
    llm["reply"] = "tomato"
    assert ai.normalize_query("thakaali") == "tomato"
    payload = llm["calls"][0]["json"]
    assert payload["model"] == "busy/model:free"
    assert payload["models"] == ["busy/model:free", "backup/model:free"]


def test_empty_reply_falls_back(llm):
    llm["reply"] = None  # what a "thinking" model returns when it runs out of tokens
    assert ai.normalize_query("Thakaali") == "thakaali"


def test_normalize_falls_back_on_timeout(llm):
    llm["error"] = httpx.ReadTimeout("too slow")
    assert ai.normalize_query("  Thakaali  ") == "thakaali"


def test_normalize_falls_back_on_http_error(llm):
    llm["status"] = 500
    assert ai.normalize_query("Vengaayam") == "vengaayam"


def test_normalize_rejects_chatty_reply(llm):
    llm["reply"] = "Sure! The English name for that vegetable is tomato, which is used in many dishes"
    assert ai.normalize_query("thakaali") == "thakaali"


def test_normalize_without_api_key_makes_no_call(llm, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY")
    assert ai.normalize_query("Onion") == "onion"
    assert llm["calls"] == []


def test_normalize_empty_text(llm):
    assert ai.normalize_query("   ") == ""
    assert llm["calls"] == []


# ---------- parse_shopkeeper_input ----------

def test_parse_uses_llm_json(llm):
    llm["reply"] = '{"name": "Ponni Rice", "unit": "5kg", "price": 280, "quantity": 10}'
    assert ai.parse_shopkeeper_input("ponni arisi 5kg 280rs 10 bags") == {
        "name": "ponni rice", "unit": "5 kg", "price": 280.0, "quantity": 10, "source": "ai"}


def test_parse_accepts_json_in_code_fence(llm):
    llm["reply"] = '```json\n{"name": "sugar", "unit": "1 kg", "price": 45, "quantity": 30}\n```'
    result = ai.parse_shopkeeper_input("sugar 1kg rs 45 stock 30")
    assert result["source"] == "ai"
    assert result["unit"] == "1 kg"


def test_parse_falls_back_on_timeout(llm):
    llm["error"] = httpx.ConnectTimeout("no connection")
    assert ai.parse_shopkeeper_input("ponni rice 5kg 280rs 10 bags") == {
        "name": "ponni rice", "unit": "5 kg", "price": 280.0, "quantity": 10, "source": "fallback"}


def test_parse_falls_back_on_bad_json(llm):
    llm["reply"] = "I think it is rice"
    assert ai.parse_shopkeeper_input("ponni rice 5kg 280rs 10 bags")["source"] == "fallback"


def test_parse_falls_back_when_llm_gives_bad_unit(llm):
    llm["reply"] = '{"name": "ponni rice", "unit": "5 bags", "price": 280, "quantity": 10}'
    result = ai.parse_shopkeeper_input("ponni rice 5kg 280rs 10 bags")
    assert result["source"] == "fallback"
    assert result["unit"] == "5 kg"


def test_parse_falls_back_when_llm_gives_nulls(llm):
    llm["reply"] = '{"name": "ponni rice", "unit": null, "price": null, "quantity": null}'
    assert ai.parse_shopkeeper_input("ponni rice")["source"] == "fallback"


# ---------- explain_plans ----------

def test_explain_uses_llm_reply_with_known_numbers(llm):
    llm["reply"] = "Get everything from Sri Lakshmi Provision Store for Rs 173. It is only 2.4 km away."
    assert ai.explain_plans(PLANS, [STOP]) == llm["reply"]
    # the prompt carries numbers worked out in Python
    prompt = llm["calls"][0]["json"]["messages"][1]["content"]
    assert "Total to pay: Rs 173.00" in prompt


def test_explain_rejects_invented_numbers(llm):
    llm["reply"] = "Sri Lakshmi Provision Store saves you Rs 50. It has everything."
    assert ai.explain_plans(PLANS, [STOP]) == PLAN_FALLBACK


@pytest.mark.parametrize("reply", [
    "Buy from Sri Lakshmi Provision Store for Rs 173. You will save on delivery.",  # there is no saving
    "Get everything from Flipkart Minutes for Rs 173.",                             # not the place in the plan
    "Sri Lakshmi Provision Store has everything you need.",                         # no total
])
def test_explain_rejects_wrong_claims(llm, reply):
    llm["reply"] = reply
    assert ai.explain_plans(PLANS, [STOP]) == PLAN_FALLBACK


def test_explain_falls_back_on_timeout(llm):
    llm["error"] = httpx.ReadTimeout("too slow")
    assert ai.explain_plans(PLANS, [STOP]) == PLAN_FALLBACK


def test_explain_empty_result_makes_no_call(llm):
    nothing = {"best": None, "single": None, "saving": None}
    assert ai.explain_plans(nothing, []).startswith("Nobody nearby or online")
    assert llm["calls"] == []


def test_normalize_asks_the_ai_once_per_word(llm):
    llm["reply"] = "tomato"
    assert ai.normalize_query("Thakaali") == ai.normalize_query(" thakaali ") == "tomato"
    assert len(llm["calls"]) == 1


def test_normalize_does_not_remember_failures(llm):
    llm["status"] = 429
    assert ai.normalize_query("thakaali") == "thakaali"
    llm.update(status=200, reply="tomato")
    assert ai.normalize_query("thakaali") == "tomato"


@pytest.mark.parametrize("typed, name", [("Thakkali", "tomato"), (" paal ", "milk"), ("தக்காளி", "tomato")])
def test_common_tamil_words_need_no_ai(llm, typed, name):
    assert ai.normalize_query(typed) == name
    assert llm["calls"] == []
