"""ai.py with OpenRouter mocked: good replies, bad replies, timeouts, no key."""
import httpx

from app import ai

BASKET = [
    {"store_name": "Uzhavan Fresh Vegetables", "distance_km": 1.93, "is_open": True,
     "items_found": 2, "items_missing": ["toned milk", "eggs"], "basket_total": 64.0},
    {"store_name": "Sri Lakshmi Provision Store", "distance_km": 2.39, "is_open": True,
     "items_found": 4, "items_missing": [], "basket_total": 173.0},
]
BASKET_FALLBACK = ("Sri Lakshmi Provision Store has all 4 items for Rs 173.00, 2.4 km away. "
                   "No other nearby shop has every item.")


# ---------- normalize_query ----------

def test_normalize_uses_llm_reply(llm):
    llm["reply"] = "Tomato."
    assert ai.normalize_query("thakkali") == "tomato"
    assert llm["calls"][0]["timeout"] == ai.TIMEOUT_SECONDS


def test_normalize_falls_back_on_timeout(llm):
    llm["error"] = httpx.ReadTimeout("too slow")
    assert ai.normalize_query("  Thakkali  ") == "thakkali"


def test_normalize_falls_back_on_http_error(llm):
    llm["status"] = 500
    assert ai.normalize_query("Vengayam") == "vengayam"


def test_normalize_rejects_chatty_reply(llm):
    llm["reply"] = "Sure! The English name for that vegetable is tomato, which is used in many dishes"
    assert ai.normalize_query("thakkali") == "thakkali"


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


# ---------- explain_basket ----------

def test_explain_uses_llm_reply_with_known_numbers(llm):
    llm["reply"] = ("Sri Lakshmi Provision Store has all 4 items for Rs 173. "
                    "It is only 2.4 km away and open now.")
    assert ai.explain_basket(BASKET) == llm["reply"]
    # the prompt carries numbers worked out in Python
    prompt = llm["calls"][0]["json"]["messages"][1]["content"]
    assert "Basket total: Rs 173.00" in prompt


def test_explain_rejects_invented_numbers(llm):
    llm["reply"] = "Sri Lakshmi Provision Store saves you Rs 50. It has all 4 items."
    assert ai.explain_basket(BASKET) == BASKET_FALLBACK


def test_explain_falls_back_on_timeout(llm):
    llm["error"] = httpx.ReadTimeout("too slow")
    assert ai.explain_basket(BASKET) == BASKET_FALLBACK


def test_explain_empty_result_makes_no_call(llm):
    assert ai.explain_basket([]).startswith("None of the nearby shops")
    assert llm["calls"] == []
