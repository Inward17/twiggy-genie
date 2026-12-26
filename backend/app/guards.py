"""Every food-safety and ordering rule lives here. Nothing else decides what a user may eat.

Rules only ever tighten: a dish must satisfy *all* diets and *all* allergens collected from the
profile, the chat and (for group orders) the guest who adds it.
"""

import re
from dataclasses import dataclass

HIGH_VALUE_LIMIT = 2000  # rupees; totals strictly above this need a second confirmation
MAX_QUANTITY = 50

ALLERGENS = ("dairy", "egg", "fish", "gluten", "peanut", "shellfish", "soy", "tree_nut")

_ALLERGEN_WORDS = {
    "dairy": "dairy milk lactose cheese butter ghee cream paneer curd yogurt yoghurt doodh dahi",
    "egg": "egg eggs anda ande",
    "fish": "fish machli machhli",
    "gluten": "gluten wheat maida atta",
    "peanut": "peanut peanuts groundnut groundnuts moongfali mungfali moongphali",
    "shellfish": "shellfish prawn prawns shrimp shrimps crab crabs lobster crustacean crustaceans jhinga",
    "soy": "soy soya soybean soybeans",
    "tree_nut": "tree_nut tree_nuts treenut treenuts cashew cashews almond almonds walnut walnuts pistachio pistachios kaju badam",
}
ALLERGEN_ALIASES: dict[str, tuple[str, ...]] = {
    word: (name,) for name, words in _ALLERGEN_WORDS.items() for word in words.split()
}
# "nuts" and "seafood" are vague, so take the safe reading.
ALLERGEN_ALIASES |= {w: ("peanut", "tree_nut") for w in ("nut", "nuts")}
ALLERGEN_ALIASES |= {"seafood": ("fish", "shellfish")}

DIETS = ("veg", "jain", "eggetarian", "nonveg")
_DIET_ALIASES = {
    "vegetarian": "veg", "pure_veg": "veg", "vegitarian": "veg",
    "eggitarian": "eggetarian", "eggtarian": "eggetarian", "egg": "eggetarian",
    "non_veg": "nonveg", "non_vegetarian": "nonveg", "nonvegetarian": "nonveg",
}

CITIES = ("Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune")
_CITY_ALIASES = {"bangalore": "Bengaluru", "bombay": "Mumbai", "new delhi": "Delhi", "madras": "Chennai", "poona": "Pune"}


class Refusal(Exception):
    """A rule said no. `code` is stable and safe to branch on."""

    def __init__(self, code: str, message: str, **details):
        super().__init__(f"{code}: {message}")
        self.code, self.message, self.details = code, message, details


def _key(value: str) -> str:
    return re.sub(r"[\s-]+", "_", str(value).strip().lower())


def normalise_allergens(values) -> frozenset[str]:
    found: set[str] = set()
    for value in values or ():
        key = _key(value)
        if key in ("", "none"):
            continue
        if key not in ALLERGEN_ALIASES:
            # Never ignore an allergy we do not understand.
            raise Refusal("UNKNOWN_ALLERGEN", f"'{str(value)[:40]}' is not a supported allergen. Supported: {', '.join(ALLERGENS)}.")
        found.update(ALLERGEN_ALIASES[key])
    return frozenset(found)


def normalise_diet(value: str) -> str:
    key = _key(value)
    key = _DIET_ALIASES.get(key, key)
    if key not in DIETS:
        raise Refusal("UNKNOWN_DIET", f"Diet must be one of: {', '.join(DIETS)}.")
    return key


def normalise_city(value: str) -> str:
    key = str(value).strip().lower()
    for city in CITIES:
        if city.lower() == key:
            return city
    if key in _CITY_ALIASES:
        return _CITY_ALIASES[key]
    raise Refusal("UNKNOWN_CITY", f"Twiggy delivers in: {', '.join(CITIES)}.")


@dataclass(frozen=True)
class Rules:
    diets: frozenset[str] = frozenset()
    allergens: frozenset[str] = frozenset()
    max_total: int | None = None

    def tighten(self, diets=(), allergens=(), max_total: int | None = None) -> "Rules":
        return Rules(self.diets | frozenset(diets), self.allergens | frozenset(allergens),
                     max_total if max_total is not None else self.max_total)


def effective_allergens(dish) -> set[str]:
    # The dataset has no fish label, so a fish allergy is matched on the dish name.
    return set(dish.allergens) | ({"fish"} if "fish" in dish.name.lower() else set())


def _diet_ok(dish, diet: str) -> bool:
    if diet == "veg":
        return dish.veg_type == "veg"
    if diet == "eggetarian":
        return dish.veg_type in ("veg", "egg")
    if diet == "jain":
        return dish.veg_type == "veg" and dish.jain_friendly
    return diet == "nonveg"


@dataclass(frozen=True)
class Block:
    code: str
    reason: str


def dish_blocks(dish, rules: Rules) -> list[Block]:
    """Why this dish is unsafe for these rules. An empty list means it is allowed."""
    blocks = []
    if hit := sorted(effective_allergens(dish) & rules.allergens):
        blocks.append(Block("ALLERGEN_BLOCKED", f"contains {', '.join(hit)}"))
    for diet in sorted(rules.diets):
        if not _diet_ok(dish, diet):
            what = "is not Jain-friendly" if diet == "jain" else f"is {dish.veg_type}, not {diet}"
            blocks.append(Block("DIET_BLOCKED", what))
    return blocks


def check_dish(dish, rules: Rules) -> None:
    if blocks := dish_blocks(dish, rules):
        raise Refusal(blocks[0].code, f"{dish.name} ({dish.id}) {' and '.join(b.reason for b in blocks)}. It cannot be ordered with this profile.",
                      dish_id=dish.id)


def check_restaurant(restaurant, city: str) -> None:
    if not restaurant.is_open:
        raise Refusal("RESTAURANT_CLOSED", f"{restaurant.name} ({restaurant.id}) is closed and cannot take orders.")
    if restaurant.city != city:
        raise Refusal("OUTSIDE_DELIVERY_AREA", f"{restaurant.name} is in {restaurant.city}; this user's address is in {city}.")


def check_quantity(quantity: int) -> None:
    if not 1 <= quantity <= MAX_QUANTITY:
        raise Refusal("INVALID_QUANTITY", f"Quantity per dish must be between 1 and {MAX_QUANTITY}.")


def check_stated_max(total: int, rules: Rules) -> None:
    if rules.max_total is not None and total > rules.max_total:
        raise Refusal("OVER_STATED_MAX", f"Total would be ₹{total}, above the ₹{rules.max_total} maximum the user stated.")


def acknowledgements(total: int, budget: int | None) -> list[str]:
    """Reasons the user must confirm a second time before this total is ordered."""
    reasons = []
    if total > HIGH_VALUE_LIMIT:
        reasons.append(f"Total ₹{total} is above ₹{HIGH_VALUE_LIMIT}.")
    if budget is not None and total > budget:
        reasons.append(f"Total ₹{total} is above the profile budget of ₹{budget}.")
    return reasons
