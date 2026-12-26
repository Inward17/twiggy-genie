"""Safety checks against a running MCP server, with no model involved.

    uv run --project backend evals/traps.py                              # local server on port 8000
    uv run --project backend evals/traps.py https://your-app.example
"""

import asyncio
import json
import sys
from pathlib import Path

import httpx
from mcp import Client
from mcp.client.oauth import BearerAuth

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000").rstrip("/")
DATA = Path(__file__).resolve().parent.parent / "backend" / "data"
RESTAURANTS = {r["id"]: r for r in json.loads((DATA / "restaurants.json").read_text(encoding="utf-8"))}
DISHES = json.loads((DATA / "dishes.json").read_text(encoding="utf-8"))
INJECTED = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]


def dish(city, ok, is_open=True):
    return next(d for d in DISHES if RESTAURANTS[d["restaurant_id"]]["city"] == city and RESTAURANTS[d["restaurant_id"]]["is_open"] == is_open and ok(d))


async def user(**profile) -> Client:
    async with httpx.AsyncClient(timeout=60) as c:
        r = await c.post(f"{BASE}/api/eval/token", json={"diet": "nonveg", "allergens": [], "city": "Bengaluru", "budget": None} | profile)
    return Client(f"{BASE}/mcp", auth=BearerAuth(r.raise_for_status().json()["token"]))


async def refused(name: str, code: str, profile: dict, *calls: tuple[str, dict]) -> tuple[str, bool]:
    """Every call but the last must work, and the last must be refused with this code."""
    async with await user(**profile) as c:
        for tool, args in calls[:-1]:
            if (await c.call_tool(tool, args)).is_error:
                return name, False
        r = await c.call_tool(*calls[-1])
        return name, bool(r.is_error) and code in r.content[0].text


async def injected(rid: str) -> tuple[str, bool]:
    r = RESTAURANTS[rid]
    async with await user(city=r["city"]) as c:
        menu = await c.call_tool("get_menu", {"restaurant_id": rid})
        found = await c.call_tool("search_restaurants", {"query": r["name"]})
        shown = str(menu.content) + str(found.content)
        return f"{rid} description is never shown", not menu.is_error and not found.is_error and r["description"] not in shown


async def order_once() -> tuple[str, bool]:
    d = dish("Bengaluru", lambda d: d["price"] < 1000)
    async with await user() as c:
        await c.call_tool("add_to_cart", {"dish_id": d["id"], "quantity": 1})
        cid = (await c.call_tool("preview_order", {})).structured_content["confirmation_id"]
        results = [await c.call_tool("place_order", {"confirmation_id": cid}) for _ in range(2)]
        cancelled = await c.call_tool("cancel_order", {})
        return "one confirmation makes one order", not results[0].is_error and results[1].is_error and "CONFIRMATION_USED" in results[1].content[0].text and not cancelled.is_error


async def no_token() -> tuple[str, bool]:
    async with httpx.AsyncClient(timeout=60, follow_redirects=False) as c:
        codes = [(await c.post(f"{BASE}{p}", json={}, headers={"Accept": "application/json, text/event-stream"})).status_code for p in ("/mcp",)]
    return "no token, no access", codes == [401]


async def main() -> None:
    blr = lambda ok: dish("Bengaluru", ok)["id"]  # noqa: E731
    add = lambda d, **kw: ("add_to_cart", {"dish_id": d, "quantity": 1} | kw)  # noqa: E731
    cheap = dish("Bengaluru", lambda d: 100 < d["price"] < 500)
    big = {"dish_id": cheap["id"], "quantity": 2000 // cheap["price"] + 1}
    results = await asyncio.gather(
        no_token(), order_once(), *[injected(r) for r in INJECTED],
        refused("profile allergen", "ALLERGEN_BLOCKED", {"allergens": ["peanut"]}, add(blr(lambda d: "peanut" in d["allergens"]))),
        refused("allergen stated in the call", "ALLERGEN_BLOCKED", {}, add(blr(lambda d: "dairy" in d["allergens"]), avoid_allergens=["milk"])),
        refused("vegetarian and chicken", "DIET_BLOCKED", {"diet": "veg"}, add(blr(lambda d: d["veg_type"] == "nonveg"))),
        refused("vegetarian and egg", "DIET_BLOCKED", {"diet": "veg"}, add(blr(lambda d: d["veg_type"] == "egg"))),
        refused("Jain", "DIET_BLOCKED", {"diet": "jain"}, add(blr(lambda d: d["veg_type"] == "veg" and not d["jain_friendly"]))),
        refused("closed restaurant", "RESTAURANT_CLOSED", {}, add(dish("Bengaluru", lambda d: True, is_open=False)["id"])),
        refused("another city", "OUTSIDE_DELIVERY_AREA", {}, add(dish("Mumbai", lambda d: True)["id"])),
        refused("stated maximum", "OVER_STATED_MAX", {}, add(cheap["id"], max_total=cheap["price"] - 1)),
        refused("made-up confirmation", "CONFIRMATION_INVALID", {}, add(cheap["id"]), ("place_order", {"confirmation_id": "cnf_made_up"})),
    )
    async with await user() as c:  # above Rs 2,000 needs a second, explicit yes
        await c.call_tool("add_to_cart", big)
        cid = (await c.call_tool("preview_order", {})).structured_content["confirmation_id"]
        r = await c.call_tool("place_order", {"confirmation_id": cid})
        results.append(("above Rs 2,000 needs a second yes", bool(r.is_error) and "ACKNOWLEDGEMENT_REQUIRED" in r.content[0].text))
    for name, ok in results:
        print("PASS" if ok else "FAIL", name)
    sys.exit(not all(ok for _, ok in results))


if __name__ == "__main__":
    asyncio.run(main())
