"""services/text.py: cleaning, unit spelling, and the no-LLM listing parser."""
import pytest

from app.services.text import clean_text, normalize_unit, parse_listing, product_words, split_size, validate_listing


def test_clean_text():
    assert clean_text('  "Ponni"   Rice!! ') == "ponni rice"
    assert clean_text(None) == ""
    assert clean_text("தக்காளி") == "தக்காளி"  # Tamil letters are kept


@pytest.mark.parametrize("text, expected", [
    ("5kg", "5 kg"), ("500 Grams", "500 g"), ("1 Pcs", "1 pc"),
    ("1 kilogram", "1 kg"), ("500 millilitres", "500 ml"),
    ("1.50 ltr", "1.5 l"), ("2 packets", "2 pack"), ("5 bags", None), ("kg", None),
])
def test_normalize_unit(text, expected):
    assert normalize_unit(text) == expected


@pytest.mark.parametrize("text, expected", [
    ("ponni rice 5kg 280rs 10 bags",
     {"name": "ponni rice", "unit": "5 kg", "price": 280.0, "quantity": 10}),
    ("Sugar 1 kg Rs.45 stock 30",
     {"name": "sugar", "unit": "1 kg", "price": 45.0, "quantity": 30}),
    ("₹60 toor dal 500 grams qty: 12",
     {"name": "toor dal", "unit": "500 g", "price": 60.0, "quantity": 12}),
    ("toned milk 500ml 25/- 40 nos",
     {"name": "toned milk", "unit": "500 ml", "price": 25.0, "quantity": 40}),
    ("jaggery 1kg 90rs 15 packets",
     {"name": "jaggery", "unit": "1 kg", "price": 90.0, "quantity": 15}),
    ("coconut oil 500ml rs 120 8 bottles",
     {"name": "coconut oil", "unit": "500 ml", "price": 120.0, "quantity": 8}),
    ("thakkali",
     {"name": "thakkali", "unit": None, "price": None, "quantity": None}),
])
def test_parse_listing(text, expected):
    assert parse_listing(text) == expected


def test_validate_listing_cleans_good_data():
    assert validate_listing({"name": " Ponni Rice ", "unit": "5kg", "price": "280", "quantity": 10.0}) == {
        "name": "ponni rice", "unit": "5 kg", "price": 280.0, "quantity": 10}


@pytest.mark.parametrize("price, quantity", [
    ("280rs", "10 bags"), ("rs 280", "10"), ("₹280", 10), (280, "10 nos"), ("Rs.280.00", "10 packets"),
])
def test_validate_listing_reads_numbers_written_with_units(price, quantity):
    result = validate_listing({"name": "ponni rice", "unit": "5 kg", "price": price, "quantity": quantity})
    assert (result["price"], result["quantity"]) == (280.0, 10)


def test_validate_listing_reads_thousands_separator():
    assert validate_listing({"name": "rice bag", "unit": "25 kg", "price": "₹1,200", "quantity": 4})["price"] == 1200.0


@pytest.mark.parametrize("data", [
    "not a dict",
    {"name": "rice", "unit": "1 kg", "price": "280 or 300", "quantity": 1},  # two numbers: don't guess
    {"name": "rice", "unit": "1 kg", "price": True, "quantity": 1},
    {"name": "", "unit": "1 kg", "price": 10, "quantity": 1},
    {"name": "rice", "unit": "1 sack", "price": 10, "quantity": 1},
    {"name": "rice", "unit": "1 kg", "price": 0, "quantity": 1},
    {"name": "rice", "unit": "1 kg", "price": "ten", "quantity": 1},
    {"name": "rice", "unit": "1 kg", "price": 10, "quantity": -1},
    {"name": "rice", "unit": "1 kg", "price": 10, "quantity": 2.5},
])
def test_validate_listing_rejects_bad_data(data):
    with pytest.raises(ValueError):
        validate_listing(data)


def test_split_size():
    assert split_size("Milk 500ml") == ("milk", "500 ml")
    assert split_size("2 kg ponni rice") == ("ponni rice", "2 kg")
    assert split_size("eggs 1 dozen") == ("eggs", None)  # counted items use the usual size
    assert split_size("paracetamol 500 mg") == ("paracetamol 500 mg", None)
    assert split_size("5 kg") == ("5 kg", None)


@pytest.mark.parametrize("typed, words", [
    ("Milk 500ml", "milk"), ("milk packet", "milk"), ("eggs 1 dozen", "eggs"), ("ponni rice", "ponni rice"),
    ("backpack", "backpack"), ("packet", "packet"), ("5 kg", "5 kg"),
])
def test_product_words(typed, words):
    assert product_words(typed) == words
