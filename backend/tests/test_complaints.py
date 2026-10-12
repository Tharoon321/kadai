"""services/complaints.py and ai.complaint_note (OpenRouter mocked)."""
from decimal import Decimal

import httpx
import pytest

from app import ai
from app.services.complaints import fallback_note, price_gap


def test_price_gap_higher():
    gap = price_gap(24, 20)
    assert gap == {"claimed": Decimal("24.00"), "listed": Decimal("20.00"),
                   "difference": Decimal("4.00"), "percent": Decimal("20"), "direction": "higher"}


def test_price_gap_lower_and_rounding():
    gap = price_gap(18, 27)  # 33.33...% lower
    assert gap["direction"] == "lower"
    assert gap["percent"] == Decimal("33")
    assert price_gap(10.05, 10)["percent"] == Decimal("1")  # 0.5% rounds half up


@pytest.mark.parametrize("claimed, listed", [(20, 20), (20.001, 20), (10, 0)])
def test_price_gap_rejects_equal_or_bad_prices(claimed, listed):
    with pytest.raises(ValueError):
        price_gap(claimed, listed)


def test_fallback_note():
    assert fallback_note("Tomato", price_gap(36, 30)) == (
        "Claimed price Rs 36.00 is 20% higher than the listed Rs 30.00 for Tomato.")


def test_note_uses_llm_wording(llm):
    llm["reply"] = "Claimed price is 20% higher than listed."
    assert ai.complaint_note("Tomato", 36, 30) == "Claimed price is 20% higher than listed."
    prompt = llm["calls"][0]["json"]["messages"][1]["content"]
    assert "Difference: Rs 6.00 (20% higher)" in prompt


def test_note_rejects_llm_math(llm):
    llm["reply"] = "Claimed price is 25% higher than listed."  # 25 was never in the facts
    assert ai.complaint_note("Tomato", 36, 30).startswith("Claimed price Rs 36.00 is 20% higher")


def test_note_falls_back_on_timeout(llm):
    llm["error"] = httpx.ReadTimeout("slow")
    assert ai.complaint_note("Tomato", 36, 30).startswith("Claimed price Rs 36.00")


def test_note_rejects_multi_line_reply(llm):
    llm["reply"] = "Claimed price is 20% higher.\nThe shop should be warned."
    assert ai.complaint_note("Tomato", 36, 30).startswith("Claimed price Rs 36.00")
