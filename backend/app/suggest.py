"""Ideas for the time of day in India, limited to dishes this user can really order now."""

from datetime import datetime

from pydantic import BaseModel

from . import catalog, commerce
from .auth import User
from .genie import IST

SLOTS = [  # first hour, name, searches
    (5, "breakfast", ["idli", "masala dosa", "upma", "aloo paratha", "medu vada"]),
    (11, "lunch", ["biryani", "dal makhani", "thali", "chole bhature", "khichdi", "masala dosa"]),
    (16, "evening snack", ["pav bhaji", "pani puri", "bhel puri", "sprouts chaat", "medu vada"]),
    (19, "dinner", ["biryani", "kadai paneer", "butter chicken", "noodles", "curry", "khichdi"]),
    (23, "late-night craving", ["gulab jamun", "brownie", "fried rice", "kathi roll", "fruit custard", "idli"]),
]


class Suggestion(BaseModel):
    label: str
    message: str


async def suggestions(user: User, now: datetime | None = None) -> list[Suggestion]:
    hour = (now or datetime.now(IST)).hour
    _, slot, queries = next((s for s in reversed(SLOTS) if hour >= s[0]), SLOTS[-1])
    rules, out = await commerce.current_rules(user), []
    if usual := await commerce.past_orders(user.id, limit=1):
        out.append(Suggestion(label=f"My usual from {usual[0].restaurant_name}", message=f"Order my usual from {usual[0].restaurant_name}"))
    for q in queries:
        if hits := catalog.search(city=user.city, lat=user.lat, lng=user.lng, rules=rules, query=q, limit=1).hits:
            name = hits[0].dishes[0].name.split(" (")[0]
            out.append(Suggestion(label=f"{name} for {slot}", message=f"Show me {name} options"))
        if len(out) == 4:
            break
    return out
