"""Plain-Python text helpers: cleaning searches and reading product listings.

These are the fallbacks used when the LLM is down, and the validators
that check whatever the LLM returns.
"""
import re

# Every spelling we accept for a unit, mapped to the unit the database stores.
UNIT_WORDS = {
    "kg": "kg", "kgs": "kg", "kilo": "kg", "kilos": "kg", "kilogram": "kg", "kilograms": "kg",
    "g": "g", "gm": "g", "gms": "g", "gram": "g", "grams": "g",
    "l": "l", "ltr": "l", "ltrs": "l", "litre": "l", "litres": "l", "liter": "l", "liters": "l",
    "ml": "ml", "millilitre": "ml", "millilitres": "ml", "milliliter": "ml", "milliliters": "ml",
    "pc": "pc", "pcs": "pc", "piece": "pc", "pieces": "pc",
    "pack": "pack", "packs": "pack", "packet": "pack", "packets": "pack",
    "strip": "strip", "strips": "strip",
    "dozen": "dozen",
    "m": "m", "mtr": "m", "metre": "m", "metres": "m", "meter": "m", "meters": "m",
}

_NUM = r"(\d+(?:\.\d+)?)"
_UNITS = "|".join(sorted(UNIT_WORDS, key=len, reverse=True))  # longest first: "kgs" before "kg"

UNIT_RE = re.compile(_NUM + r"\s*(" + _UNITS + r")\b", re.IGNORECASE)
PRICE_RE = re.compile(
    r"(?:\b(?:rs|inr)\.?|₹)\s*" + _NUM            # rs 280, rs.280, ₹280
    + r"|" + _NUM + r"\s*(?:(?:rs|rupees?)\b\.?|₹|/-)",  # 280rs, 280 rupees, 280/-
    re.IGNORECASE,
)
# Runs after the pack size is cut out, so "15 packets" here means 15 in stock.
STOCK_RE = re.compile(
    r"\b(?:stock|qty|quantity)\s*[:=-]?\s*(\d+)"  # stock 10, qty: 10
    + r"|\b(\d+)\s*(?:bags?|nos?|units?|packets?|packs?|pcs|pieces|boxes|box|bottles?|tins?"
    + r"|in stock|left|available)\b",             # 10 bags, 15 packets
    re.IGNORECASE,
)
PACK_WORD_RE = re.compile(r"\s+(?:packs?|packets?|pouch|pouches)$")
FILLER_RE = re.compile(r"\b(?:for|at|each|per|price|rate|only)\b|[@/:=\-]")

# Same rule as the CHECK on products.unit, and the amount must be above 0
UNIT_PATTERN = r"^([0-9]*[1-9][0-9]*(\.[0-9]+)?|0+\.[0-9]*[1-9][0-9]*) (kg|g|l|ml|pc|pack|strip|dozen|m)$"


# Everyday Tamil words and other names for the same product, so common searches work
# without the AI and don't use up its daily limit.
TAMIL_WORDS = {
    "thakkali": "tomato", "தக்காளி": "tomato", "vengayam": "onion", "வெங்காயம்": "onion",
    "paal": "milk", "பால்": "milk", "thayir": "curd", "தயிர்": "curd", "arisi": "rice", "அரிசி": "rice",
    "muttai": "eggs", "முட்டை": "eggs", "sakkarai": "sugar", "சர்க்கரை": "sugar", "uppu": "salt", "உப்பு": "salt",
    "urulaikizhangu": "potato", "உருளைக்கிழங்கு": "potato", "kathirikkai": "brinjal", "கத்திரிக்காய்": "brinjal",
    "vendakkai": "ladies finger", "வெண்டைக்காய்": "ladies finger", "murungakkai": "drumstick",
    "vellarikkai": "cucumber", "thengai": "coconut", "தேங்காய்": "coconut", "kothamalli": "coriander leaves",
    "karuveppilai": "curry leaves", "ulundhu": "urad dal",
    "dhal": "dal", "toor dhal": "toor dal", "urad dhal": "urad dal", "thuvaram paruppu": "toor dal",
    "wheat flour": "wheat atta", "filter coffee": "coffee powder",
}


def clean_text(text: str | None) -> str:
    """Lowercase, drop quotes and brackets, and collapse spaces. Keeps Tamil letters."""
    if not text:
        return ""
    text = re.sub(r"[\"'`!?,;()\[\]{}]", " ", text.lower())
    return " ".join(text.split())


def _number(value: str) -> str:
    """'5' -> '5', '1.50' -> '1.5', '2.0' -> '2'."""
    return f"{float(value):g}"


def normalize_unit(text: str) -> str | None:
    """Turn '5kg', '500 Grams', '1 Pcs' into the database form ('5 kg'). None if not a unit."""
    match = re.fullmatch(_NUM + r"\s*(" + _UNITS + r")", clean_text(text), re.IGNORECASE)
    if not match:
        return None
    return f"{_number(match.group(1))} {UNIT_WORDS[match.group(2).lower()]}"


def split_size(text: str) -> tuple[str, str | None]:
    """A typed basket item without its pack size: 'Milk 500ml' -> ('milk', '500 ml').

    The size is None if there is none, or if it isn't a weight or volume.
    """
    clean = clean_text(text)
    match = UNIT_RE.search(clean)
    if not match:
        return clean, None
    name = " ".join((clean[: match.start()] + " " + clean[match.end():]).split())
    unit = normalize_unit(match.group())
    if not name or not unit or not re.match(UNIT_PATTERN, unit):
        return clean, None
    return name, unit if unit.split()[1] in ("kg", "g", "l", "ml") else None


def product_words(text: str) -> str:
    """A search without its pack size: 'Milk 500ml' and 'milk packet' -> 'milk'."""
    return PACK_WORD_RE.sub("", split_size(text)[0])


def _take(pattern: re.Pattern, text: str) -> tuple[re.Match | None, str]:
    """Find the pattern and return (match, text with the match cut out)."""
    match = pattern.search(text)
    if not match:
        return None, text
    return match, text[: match.start()] + " " + text[match.end():]


def _first_group(match: re.Match) -> str:
    return next(group for group in match.groups() if group)


def parse_listing(text: str) -> dict:
    """Read a shopkeeper's message like 'ponni rice 5kg 280rs 10 bags' without the LLM.

    Returns {name, unit, price, quantity}. Anything it can't find is None,
    so the shopkeeper fills it in on the form.
    """
    rest = clean_text(text)

    price_match, rest = _take(PRICE_RE, rest)
    unit_match, rest = _take(UNIT_RE, rest)
    stock_match, rest = _take(STOCK_RE, rest)
    name = " ".join(FILLER_RE.sub(" ", rest).split()).strip(" .")

    unit = None
    if unit_match:
        unit = f"{_number(unit_match.group(1))} {UNIT_WORDS[unit_match.group(2).lower()]}"

    return {
        "name": name or None,
        "unit": unit,
        "price": float(_first_group(price_match)) if price_match else None,
        "quantity": int(_first_group(stock_match)) if stock_match else None,
    }


def _single_number(value) -> float:
    """A number, or a string holding exactly one number ("280rs", "₹1,200", "10 bags").

    Only reads digits; never calculates. Raises ValueError otherwise.
    """
    if isinstance(value, bool):
        raise ValueError("not a number")
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        numbers = re.findall(r"\d+(?:\.\d+)?", value.replace(",", ""))
        if len(numbers) == 1:
            return float(numbers[0])
    raise ValueError("not a single number")


def validate_listing(data: object) -> dict:
    """Check a listing the LLM returned. Raises ValueError if anything is missing or wrong."""
    if not isinstance(data, dict):
        raise ValueError("listing is not a JSON object")

    name = clean_text(str(data.get("name") or ""))
    if not name or len(name) > 80:
        raise ValueError("bad name")

    unit = normalize_unit(str(data.get("unit") or ""))
    if unit is None or not re.match(UNIT_PATTERN, unit):
        raise ValueError("bad unit")

    try:
        price = _single_number(data.get("price"))
        quantity_value = _single_number(data.get("quantity"))
    except ValueError:
        raise ValueError("price or quantity is not a number") from None
    if not 0 < price <= 1_000_000:
        raise ValueError("price out of range")
    if quantity_value < 0 or not quantity_value.is_integer():
        raise ValueError("quantity must be a whole number, 0 or more")

    return {"name": name, "unit": unit, "price": round(price, 2), "quantity": int(quantity_value)}
