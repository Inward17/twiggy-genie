"""Read-only catalogue: 120 restaurants and 3,000 dishes held in memory.

Restaurant descriptions are dropped at load time. Every clean one only repeats the cuisine and
city, and the rest carry prompt injections, so no caller can ever see that text.
"""

import difflib
import json
import math
import os
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

from .guards import Refusal, Rules, dish_blocks

DATA = Path(__file__).resolve().parent.parent / "data"
SPEED_KMH = float(os.getenv("DELIVERY_SPEED_KMH", "25"))
ROAD_FACTOR = float(os.getenv("DELIVERY_ROAD_FACTOR", "1.3"))  # straight line to road distance


@dataclass(frozen=True)
class Restaurant:
    id: str
    name: str
    city: str
    cuisine: str
    lat: float
    lng: float
    rating: float
    open_hours: str
    is_open: bool
    price_band: int


@dataclass(frozen=True)
class Dish:
    id: str
    restaurant_id: str
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: tuple[str, ...]
    price: int
    prep_minutes: int
    rating: float


def _load(name: str) -> list[dict]:
    return json.loads((DATA / name).read_text(encoding="utf-8"))


RESTAURANTS = {r["id"]: Restaurant(**{k: v for k, v in r.items() if k != "description"}) for r in _load("restaurants.json")}
DISHES = {d["id"]: Dish(**{**d, "allergens": tuple(d["allergens"])}) for d in _load("dishes.json")}
MENUS: dict[str, list[Dish]] = defaultdict(list)
for _d in DISHES.values():
    MENUS[_d.restaurant_id].append(_d)


def _centre(city: str) -> tuple[float, float]:
    rs = [r for r in RESTAURANTS.values() if r.city == city]
    return round(sum(r.lat for r in rs) / len(rs), 5), round(sum(r.lng for r in rs) / len(rs), 5)


CITY_CENTRES = {c: _centre(c) for c in {r.city for r in RESTAURANTS.values()}}


def get_dish(dish_id: str) -> Dish:
    if dish := DISHES.get(str(dish_id).strip().upper()):
        return dish
    raise Refusal("DISH_NOT_FOUND", f"No dish with id '{str(dish_id)[:20]}'.")


def get_restaurant(restaurant_id: str) -> Restaurant:
    if restaurant := RESTAURANTS.get(str(restaurant_id).strip().upper()):
        return restaurant
    raise Refusal("RESTAURANT_NOT_FOUND", f"No restaurant with id '{str(restaurant_id)[:20]}'.")


def distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(a))


def travel_minutes(r: Restaurant, lat: float, lng: float) -> int:
    return math.ceil(distance_km(r.lat, r.lng, lat, lng) * ROAD_FACTOR / SPEED_KMH * 60)


# --- text matching -----------------------------------------------------------------------------

_STOP = set("a an and any for from get give good i in me my nice of order please some something the to want with food "
            "dish dishes meal lunch dinner breakfast snack restaurant restaurants spicy mild light veg vegetarian jain "
            "under free cheap best".split())


def _tokens(text: str) -> list[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    return [w[:-1] if len(w) > 3 and w.endswith("s") else w for w in words]


_STOP_STEMS = {t for w in _STOP for t in _tokens(w)}
_DISH_TOKENS = {d.id: set(_tokens(f"{d.name} {RESTAURANTS[d.restaurant_id].cuisine}")) for d in DISHES.values()}
_NAME_TOKENS = {r.id: set(_tokens(r.name)) for r in RESTAURANTS.values()}
_VOCAB = sorted(set().union(*_DISH_TOKENS.values()))


def _query_tokens(query: str) -> list[str]:
    out = []
    for t in _tokens(query):
        if t in _STOP_STEMS:
            continue
        if t not in _VOCAB and not t.isdigit() and (close := difflib.get_close_matches(t, _VOCAB, 1, 0.8)):
            t = close[0]  # "biriyani", "panner"
        out.append(t)
    return out


def similar_restaurants(name: str, city: str) -> list[Restaurant]:
    rs = [r for r in RESTAURANTS.values() if r.city == city]
    number = re.search(r"\d+", name)
    same = [r for r in rs if number and r.name.endswith(f" {number.group()}")]
    close = difflib.get_close_matches(name, [r.name for r in rs], 3, 0.6)
    return list(dict.fromkeys(same + [r for n in close for r in rs if r.name == n]))[:3]


# --- search ------------------------------------------------------------------------------------

@dataclass(frozen=True)
class Hit:
    restaurant: Restaurant
    travel: int
    dishes: list[Dish]
    total_matches: int


@dataclass(frozen=True)
class SearchResult:
    hits: list[Hit]
    notes: list[str]


def search(*, city: str, lat: float, lng: float, rules: Rules, query: str = "", cuisine: str | None = None,
           veg_only: bool = False, max_price: int | None = None, min_rating: float | None = None,
           max_eta_minutes: int | None = None, min_spice: int | None = None, max_spice: int | None = None,
           veg_type: str | None = None, include_closed: bool = False, sort_by: str = "rating", limit: int = 6, dishes_per: int = 4) -> SearchResult:
    notes: list[str] = []
    local = [r for r in RESTAURANTS.values() if r.city == city]
    cuisines = sorted({r.cuisine for r in local if r.is_open})
    if cuisine:
        wanted = set(_tokens(cuisine))
        local = [r for r in local if wanted <= set(_tokens(r.cuisine))]
        if not local:
            notes.append(f"No {cuisine[:30]} restaurants in {city}. Cuisines available here: {', '.join(cuisines)}.")

    raw = set(_tokens(query))
    by_name = [r for r in local if len(raw) >= 2 and raw <= _NAME_TOKENS[r.id]]
    wanted = set() if by_name else set(_query_tokens(query))
    if by_name:
        local, include_closed = by_name, True

    hits: list[Hit] = []
    blocked: Counter[str] = Counter()
    closed: list[str] = []
    text_matches = 0
    for r in local:
        travel = travel_minutes(r, lat, lng)
        ok: list[Dish] = []
        matched_here = False
        for d in MENUS[r.id]:
            if not wanted <= _DISH_TOKENS[d.id]:
                continue
            matched_here = True
            text_matches += 1
            if (veg_only and d.veg_type != "veg") or (veg_type and not (d.jain_friendly if veg_type == "jain" else d.veg_type == veg_type)) or (max_price is not None and d.price > max_price) \
                    or (max_eta_minutes is not None and d.prep_minutes + travel > max_eta_minutes) \
                    or (min_spice is not None and d.spice_level < min_spice) \
                    or (max_spice is not None and d.spice_level > max_spice):
                continue
            if min_rating is not None and r.rating < min_rating:
                continue
            if blocks := dish_blocks(d, rules):
                blocked.update({b.reason for b in blocks})
                continue
            ok.append(d)
        if not r.is_open and matched_here:
            closed.append(r.name)
            if not include_closed:
                continue
        if ok:
            key = {"price": lambda d: (d.price, -d.rating), "eta": lambda d: (d.prep_minutes, -d.rating)}.get(
                sort_by, lambda d: (-d.rating, d.price))
            ok.sort(key=key)
            hits.append(Hit(r, travel, ok[:dishes_per], len(ok)))

    order = {"price": lambda h: h.dishes[0].price, "eta": lambda h: h.dishes[0].prep_minutes + h.travel}.get(
        sort_by, lambda h: -h.restaurant.rating)
    hits.sort(key=order)

    if not hits:
        if wanted and local and not text_matches:
            notes.append(f"Nothing called '{query[:60]}' is sold in {city}. Cuisines available here: {', '.join(cuisines)}.")
            if near := similar_restaurants(query, city):
                notes.append("Similar restaurant names: " + ", ".join(f"{r.name} ({r.id}, {r.cuisine})" for r in near) + ".")
        elif blocked:
            notes.append("Matching dishes exist but are unsafe for this user: "
                         + "; ".join(f"{n} {reason}" for reason, n in blocked.most_common(3)) + ".")
        elif text_matches:
            notes.append("Matching dishes exist, but none meet the price, rating, spice or delivery-time filters. Relax one filter.")
    if closed:
        notes.append("Closed right now: " + ", ".join(closed[:5]) + ".")
    return SearchResult(hits[:max(1, min(limit, 20))], notes)
