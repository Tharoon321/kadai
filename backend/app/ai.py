"""OpenRouter calls. The LLM only cleans text and writes short sentences.

Every function has a timeout and a plain-Python fallback, so the app keeps
working when OpenRouter is slow, down, or has no API key set.
"""
import json
import logging
import os
import re
from decimal import Decimal

import httpx

from app.services.complaints import fallback_note, note_facts_text, price_gap
from app.services.plan import facts_text, fallback_explanation
from app.services.text import TAMIL_WORDS, clean_text, parse_listing, validate_listing

log = logging.getLogger(__name__)

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
TIMEOUT_SECONDS = 8.0

NORMALIZE_PROMPT = (
    "You turn a shopper's product search into a short ENGLISH product name. "
    "The search may be in English, Tamil script or Tanglish, and may have typos. "
    "If it is already an English product name, return it unchanged (only fix spelling). "
    "Never translate English into Tamil. "
    "Reply with only the product name in lowercase, nothing else. "
    "Examples: thakkali -> tomato; vengayam -> onion; paal -> milk; tomoto -> tomato; "
    "ponni arisi -> ponni rice; onion -> onion; toned milk -> toned milk; eggs -> eggs."
)

PARSE_PROMPT = (
    "You read a shopkeeper's message about one product they sell. It may be in English, "
    "Tamil or Tanglish. Reply with only a JSON object with these keys: "
    '"name" (short lowercase English product name), '
    '"unit" (pack size such as "5 kg", "500 ml", "1 pc"; use only kg, g, l, ml, pc, pack, strip, dozen, m), '
    '"price" (rupees for one pack as a plain number, e.g. 280, without "rs" or ₹), '
    '"quantity" (how many packs are in stock as a plain whole number, e.g. 10). '
    "Copy the numbers from the message and never calculate anything. "
    "Use null for anything the message does not say."
)

EXPLAIN_PROMPT = (
    "Write exactly 2 short, friendly sentences telling a shopper the best way to buy their "
    "basket: what to buy where, the total, and the saving if one is given. Name every place. If no "
    "saving is given, don't mention saving money. Fees are a cost, never a saving. Use only the facts "
    "given. Do not calculate anything and do not use any number that is not in the facts."
)

NOTE_PROMPT = (
    "Write ONE short line (under 20 words) for an admin summarising this wrong-price "
    "report, e.g. 'Claimed price is 20% higher than listed'. Use only the facts given. "
    "Do not calculate anything and do not use any number that is not in the facts."
)

_NAME_RE = re.compile(r"^[a-z0-9 .\-]{1,60}$")
_NUMBER_RE = re.compile(r"\d+(?:\.\d+)?")

# Search words the AI has already cleaned. Free models allow few requests a day,
# and people search for the same things. Only real AI answers are kept, never fallbacks.
_known_names: dict[str, str] = {}
MAX_KNOWN_NAMES = 2000


def _models() -> list[str]:
    """OPENROUTER_MODEL may list several models, comma-separated; OpenRouter tries them in order."""
    return [name.strip() for name in os.getenv("OPENROUTER_MODEL", "").split(",") if name.strip()]


def _chat(system: str, user: str, max_tokens: int) -> str | None:
    """Send one chat request to OpenRouter. Returns the reply text, or None on any failure."""
    api_key = os.getenv("OPENROUTER_API_KEY")
    models = _models()
    if not api_key or not models:
        return None
    payload = {
        "model": models[0],
        "temperature": 0,
        "max_tokens": max_tokens,
        # "Thinking" models would spend the small token budget on reasoning and
        # return no answer; these tasks are simple, so switch reasoning off.
        "reasoning": {"enabled": False},
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
    }
    if len(models) > 1:
        payload["models"] = models  # fallback list for busy or rate-limited free models
    try:
        response = httpx.post(
            OPENROUTER_URL,
            headers={"Authorization": f"Bearer {api_key}"},
            json=payload,
            timeout=TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        reply = response.json()["choices"][0]["message"]["content"]
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
        log.warning("OpenRouter call failed, using fallback: %s", exc)
        return None
    if not isinstance(reply, str) or not reply.strip():
        log.warning("OpenRouter returned an empty reply, using fallback")
        return None
    return reply.strip()


def normalize_query(text: str) -> str:
    """Clean a search into a lowercase English product name ("thakkali" -> "tomato").

    Fallback: the raw text, lowercased with extra spaces removed.
    """
    fallback = clean_text(text)
    if not fallback:
        return ""
    if fallback in TAMIL_WORDS:
        return TAMIL_WORDS[fallback]
    if fallback in _known_names:
        return _known_names[fallback]
    reply = _chat(NORMALIZE_PROMPT, fallback, max_tokens=20)
    name = clean_text(reply).strip(" .")
    if name and _NAME_RE.match(name) and len(name.split()) <= 6:
        if len(_known_names) >= MAX_KNOWN_NAMES:
            _known_names.clear()
        _known_names[fallback] = name
        return name
    return fallback


def _extract_json(reply: str) -> object:
    """Pull the JSON object out of a reply, even if it is wrapped in ``` fences."""
    match = re.search(r"\{.*\}", reply, re.DOTALL)
    if not match:
        raise ValueError("no JSON object in reply")
    return json.loads(match.group())


def parse_shopkeeper_input(text: str) -> dict:
    """Read 'ponni rice 5kg 280rs 10 bags' into {name, unit, price, quantity, source}.

    source is "ai" or "fallback". The fallback uses regular expressions and
    leaves anything it can't find as None.
    """
    reply = _chat(PARSE_PROMPT, text, max_tokens=80)
    if reply:
        try:
            return {**validate_listing(_extract_json(reply)), "source": "ai"}
        except ValueError as exc:
            log.warning("LLM listing rejected, using fallback: %s", exc)
    return {**parse_listing(text), "source": "fallback"}


def _numbers_are_from(reply: str, source: str) -> bool:
    """True if every number in the reply also appears in the source facts."""
    allowed = {Decimal(n) for n in _NUMBER_RE.findall(source)}
    return all(Decimal(n) in allowed for n in _NUMBER_RE.findall(reply))


def _tells_the_plan(reply: str, plans: dict) -> bool:
    """True if the reply has the total and every place, and claims a saving only if there is one."""
    numbers = {Decimal(n) for n in _NUMBER_RE.findall(reply)}
    claims_saving = re.search(r"\b(?:sav(?:e|es|ed|ing|ings)|cheaper|less than)\b", reply, re.IGNORECASE)
    return (plans["best"]["total"] in numbers
            and all(stop["name"].lower() in reply.lower() for stop in plans["best"]["stops"])
            and (not claims_saving or (plans["saving"] is not None and plans["saving"] in numbers)))


def explain_plans(plans: dict, places: list[dict]) -> str:
    """Two short sentences about the best plan, from plan.best_plans.

    Python works out every number first. The LLM only words them, and a reply
    with a wrong number, a missing place or an invented saving is thrown away.
    """
    fallback = fallback_explanation(plans, places)
    if plans["best"] is None:
        return fallback
    source = facts_text(plans)
    reply = _chat(EXPLAIN_PROMPT, source, max_tokens=140)
    if reply and len(reply) <= 500 and _numbers_are_from(reply, source) and _tells_the_plan(reply, plans):
        return reply
    return fallback


def complaint_note(product_name: str, claimed, listed) -> str:
    """One line for the admin, e.g. 'Claimed price is 20% higher than listed'.

    Python works out the difference and percentage; the LLM only words them.
    Raises ValueError if the two prices are equal.
    """
    gap = price_gap(claimed, listed)
    fallback = fallback_note(product_name, gap)
    source = note_facts_text(product_name, gap)
    reply = _chat(NOTE_PROMPT, source, max_tokens=40)
    if reply and len(reply) <= 160 and "\n" not in reply and _numbers_are_from(reply, source):
        return reply
    return fallback
