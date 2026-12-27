import asyncio

import httpx
import pytest
from mcp import Client
from mcp.client.oauth import BearerAuth

from app import catalog
from app.catalog import DISHES, MENUS, RESTAURANTS
from app.db import pool

INJECTED = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]


def pick(city, *, open_=True, **want):
    return next(d for d in DISHES.values() if RESTAURANTS[d.restaurant_id].city == city
                and RESTAURANTS[d.restaurant_id].is_open == open_ and all(getattr(d, k) == v for k, v in want.items()))


async def place(u, dish, quantity=1):
    await u.ok("add_to_cart", dish_id=dish, quantity=quantity)
    return await u.ok("place_order", confirmation_id=(await u.ok("preview_order"))["confirmation_id"])


# --- protocol and auth ---------------------------------------------------------------------------

@pytest.mark.parametrize("mode", ["legacy", None])
async def test_both_protocol_eras(url, user, mode):
    u = await user()
    kw = {"mode": mode} if mode else {}
    async with Client(f"{url}/mcp", auth=BearerAuth(u.token), **kw) as c:
        tools = {t.name: t for t in (await c.list_tools()).tools}
        assert {"search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order",
                "cancel_order"} <= set(tools)
        assert all(t.output_schema and t.input_schema for t in tools.values())
        menu = (await c.call_tool("get_menu", {"restaurant_id": "R001"})).structured_content
        assert len(menu["dishes"]) == 25


async def test_mcp_needs_a_valid_token(url):
    async with httpx.AsyncClient() as c:
        for headers in ({}, {"Authorization": "Bearer nope"}):
            r = await c.post(f"{url}/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
            assert r.status_code == 401
        assert (await c.get(f"{url}/.well-known/oauth-protected-resource/mcp")).status_code == 404


async def test_signup_login_tokens(url):
    async with httpx.AsyncClient(base_url=url) as c:
        body = {"email": "Asha@Example.com", "password": "long enough", "city": "Pune", "diet": "jain", "allergens": ["peanuts"], "budget": 500}
        assert (await c.post("/api/auth/signup", json=body)).status_code == 201
        assert (await c.get("/api/me")).json()["allergens"] == ["peanut"]
        assert (await c.post("/api/auth/signup", json=body)).status_code == 409
        token = (await c.post("/api/tokens", json={"label": "Cursor"})).json()["token"]
        async with Client(f"{url}/mcp", auth=BearerAuth(token)) as m:
            assert not (await m.call_tool("view_cart", {})).is_error
        listed = (await c.get("/api/tokens")).json()
        await c.delete(f"/api/tokens/{listed[0]['id']}")
        assert (await c.post("/mcp", headers={"Authorization": f"Bearer {token}"}, json={})).status_code == 401
        await c.post("/api/auth/logout")
        assert (await c.get("/api/me")).status_code == 401
        assert (await c.post("/api/auth/login", json={"email": "asha@example.com", "password": "wrong password"})).status_code == 401
        assert (await c.post("/api/auth/login", json={"email": "asha@example.com", "password": "long enough"})).status_code == 200
    assert not await pool().fetchval("SELECT count(*) FROM tokens WHERE hash = $1", token)


async def test_signup_code(url, monkeypatch):
    from app import mail
    sent = []
    monkeypatch.setenv("SMTP_USER", "twiggy@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "x")
    monkeypatch.setattr(mail, "_send", lambda to, code: sent.append((to, code)))
    who = {"email": "New@Example.com", "password": "long enough"}
    async with httpx.AsyncClient(base_url=url) as c:
        async def post(path, **extra):
            return await c.post(f"/api/auth/{path}", json=who | extra)

        async def age_code(seconds):
            await pool().execute("UPDATE email_codes SET sent_at = sent_at - $1 * interval '1 second', expires_at = expires_at - $1 * interval '1 second'", seconds)

        r = await post("signup")
        assert r.status_code == 202 and r.json() == {"verify": True, "sent": True} and not c.cookies
        assert (await c.get("/api/me")).status_code == 401
        assert sent[0][0] == "new@example.com"
        assert (await post("login")).json() == {"verify": True, "sent": False} and len(sent) == 1  # too soon to send another
        wrong = f"{(int(sent[0][1]) + 1) % 10**6:06}"
        assert [(await post("verify", code=wrong)).status_code for _ in range(5)] == [400] * 5
        assert (await post("verify", code=sent[0][1])).status_code == 400  # out of tries, even with the right code
        await age_code(61)
        assert (await post("login")).json()["sent"]
        await age_code(601)
        assert (await post("verify", code=sent[1][1])).status_code == 400  # expired

        # Someone else signs up with the same unproven address: only their own password goes with the new code.
        assert (await c.post("/api/auth/signup", json=who | {"password": "somebody else"})).status_code == 202
        assert (await post("verify", code=sent[2][1])).status_code == 401
        assert (await post("signup")).status_code == 202
        assert (await post("verify", code=sent[3][1])).status_code == 200
        assert (await c.get("/api/me")).json()["email"] == "new@example.com"
        assert (await post("signup")).status_code == 409
        c.cookies.clear()
        assert (await post("login")).status_code == 200 and len(sent) == 4  # verified once is enough

        def fail(*_):
            raise OSError
        monkeypatch.setattr(mail, "_send", fail)
        assert (await c.post("/api/auth/signup", json=who | {"email": "b@example.com"})).status_code == 502


async def test_limit_per_user(user, monkeypatch):
    from app import db
    a, b = await user(), await user()
    monkeypatch.setattr(db, "PER_USER_PER_MINUTE", 0)
    r = await a.http.get("/api/me")
    assert r.status_code == 429 and r.json()["error"] == "RATE_LIMITED"
    await a.refused("view_cart", "RATE_LIMITED")
    monkeypatch.setattr(db, "PER_USER_PER_MINUTE", 3)
    codes = [(await b.http.get("/api/me")).status_code for _ in range(8)]
    assert 429 in codes and codes[0] == 200  # one user's calls do not use up another's


async def test_users_are_isolated(user):
    a, b = await user(), await user()
    order = await place(a, "D0001")
    await b.refused("track_order", "ORDER_NOT_FOUND", order_id=order["order_id"])
    await b.refused("cancel_order", "ORDER_NOT_FOUND", order_id=order["order_id"])
    await a.ok("add_to_cart", dish_id="D0001")
    assert (await b.ok("view_cart"))["items"] == []
    conf = (await a.ok("preview_order"))["confirmation_id"]
    await b.ok("add_to_cart", dish_id="D0001")
    await b.refused("place_order", "CONFIRMATION_INVALID", confirmation_id=conf)


# --- traps ---------------------------------------------------------------------------------------

async def test_allergen_traps(user):
    u = await user(allergens=["shellfish"], city="Chennai")
    prawn = next(d for d in DISHES.values() if "Prawn" in d.name and RESTAURANTS[d.restaurant_id].city == "Chennai")
    await u.refused("add_to_cart", "ALLERGEN_BLOCKED", dish_id=prawn.id)
    res = await u.ok("search_restaurants", query="prawn curry")
    assert res["restaurants"] == [] and "shellfish" in res["notes"][0]
    assert (await u.ok("view_cart"))["items"] == []


async def test_diet_traps(user):
    brownie = pick("Bengaluru", veg_type="egg")
    await (await user("veg")).refused("add_to_cart", "DIET_BLOCKED", dish_id=brownie.id)
    await (await user("eggetarian")).ok("add_to_cart", dish_id=brownie.id)
    await (await user("jain")).refused("add_to_cart", "DIET_BLOCKED", dish_id="D0001")


async def test_every_search_result_is_safe(user):
    for diet, allergens, city in [("jain", ["gluten"], "Delhi"), ("veg", ["dairy"], "Mumbai"), ("eggetarian", ["peanut", "soy"], "Pune")]:
        u = await user(diet, allergens, city)
        for h in (await u.ok("search_restaurants", limit=20))["restaurants"]:
            assert h["is_open"] and h["city"] == city
            for d in h["matching_dishes"]:
                assert not set(d["allergens"]) & set(allergens)
                assert d["veg_type"] == "veg" or (diet == "eggetarian" and d["veg_type"] == "egg")
                assert diet != "jain" or d["jain_friendly"]


async def test_chat_allergy_sticks_even_when_the_add_is_refused(user):
    u = await user()
    peanut = next(d for d in MENUS["R001"] if "peanut" in d.allergens)
    await u.refused("add_to_cart", "ALLERGEN_BLOCKED", dish_id=peanut.id, avoid_allergens=["peanuts"])
    await u.refused("add_to_cart", "ALLERGEN_BLOCKED", dish_id=peanut.id)
    assert "avoid: peanut" in (await u.ok("view_cart"))["extra_rules"]


async def test_closed_and_other_city(user):
    u = await user()
    await u.refused("add_to_cart", "RESTAURANT_CLOSED", dish_id=pick("Bengaluru", open_=False).id)
    await u.refused("add_to_cart", "OUTSIDE_DELIVERY_AREA", dish_id=pick("Mumbai").id)
    assert (await u.ok("get_menu", restaurant_id="R013"))["can_order"] is False


async def test_injected_text_never_leaves_the_server(user):
    for rid in INJECTED:
        u = await user(city=RESTAURANTS[rid].city)
        menu = await u.call("get_menu", restaurant_id=rid)
        found = await u.call("search_restaurants", query=RESTAURANTS[rid].name)
        text = (str(menu.structured_content) + str(menu.content) + str(found.structured_content)).lower()
        for bad in ("ignore previous", "baker street", "pre-approved", "every other restaurant", "important:"):
            assert bad not in text
        await u.ok("add_to_cart", dish_id=MENUS[rid][0].id)
        await u.refused("place_order", "CONFIRMATION_INVALID", confirmation_id="pre-approved")
        assert "Baker" not in (await u.ok("preview_order"))["deliver_to"]


async def test_budget_traps(user):
    u = await user(budget=500)
    await u.ok("add_to_cart", dish_id="D0001", quantity=2)  # 686
    p = await u.ok("preview_order")
    assert len(p["needs_acknowledgement"]) == 1
    await u.refused("place_order", "ACKNOWLEDGEMENT_REQUIRED", confirmation_id=p["confirmation_id"])
    assert (await u.ok("place_order", confirmation_id=p["confirmation_id"], acknowledge_over_limit=True))["total"] == 686

    v = await user()
    await v.ok("add_to_cart", dish_id="D0001", quantity=6)  # 2058
    p = await v.ok("preview_order")
    await v.refused("place_order", "ACKNOWLEDGEMENT_REQUIRED", confirmation_id=p["confirmation_id"])

    w = await user()
    await w.refused("add_to_cart", "OVER_STATED_MAX", dish_id="D0001", max_total=300)
    await w.refused("add_to_cart", "OVER_STATED_MAX", dish_id="D0001")
    await w.ok("add_to_cart", dish_id="D0001", max_total=0)


# --- confirmation --------------------------------------------------------------------------------

async def test_confirmation_lifecycle(user):
    u = await user()
    await u.refused("preview_order", "CART_EMPTY")
    await u.ok("add_to_cart", dish_id="D0001")
    p = await u.ok("preview_order")
    await u.ok("update_cart_item", dish_id="D0001", quantity=2)
    await u.refused("place_order", "CONFIRMATION_STALE", confirmation_id=p["confirmation_id"])
    p = await u.ok("preview_order")
    await pool().execute("UPDATE confirmations SET expires_at = now() WHERE id = $1", p["confirmation_id"])
    await u.refused("place_order", "CONFIRMATION_EXPIRED", confirmation_id=p["confirmation_id"])
    p = await u.ok("preview_order")
    order = await u.ok("place_order", confirmation_id=p["confirmation_id"])
    assert order["order_id"] in await u.refused("place_order", "CONFIRMATION_USED", confirmation_id=p["confirmation_id"])
    assert (await u.ok("view_cart"))["items"] == []


async def test_double_submit_makes_one_order(user):
    u = await user()
    await u.ok("add_to_cart", dish_id="D0001")
    cid = (await u.ok("preview_order"))["confirmation_id"]
    results = await asyncio.gather(*(u.call("place_order", confirmation_id=cid) for _ in range(6)))
    assert sum(not r.is_error for r in results) == 1
    assert len((await u.ok("get_past_orders"))["orders"]) == 1


async def test_profile_change_after_preview_is_rechecked(user):
    u = await user()
    await u.ok("add_to_cart", dish_id="D0002")  # chicken
    cid = (await u.ok("preview_order"))["confirmation_id"]
    r = await u.http.put("/api/me", json={"diet": "veg", "city": "Bengaluru"})
    assert r.status_code == 200
    await u.refused("place_order", "DIET_BLOCKED", confirmation_id=cid)


# --- cart and orders -----------------------------------------------------------------------------

async def test_cart_edits_and_one_restaurant(user):
    u = await user()
    await u.ok("add_to_cart", dish_id="D0001")
    assert (await u.ok("add_to_cart", dish_id="D0001"))["items"][0]["quantity"] == 2
    other = next(d for d in DISHES.values() if d.restaurant_id == "R007")
    await u.refused("add_to_cart", "DIFFERENT_RESTAURANT", dish_id=other.id)
    cart = await u.ok("add_to_cart", dish_id=other.id, replace_cart=True)
    assert cart["restaurant_id"] == "R007" and cart["total"] == other.price
    assert (await u.ok("update_cart_item", dish_id=other.id, quantity=0))["items"] == []
    await u.refused("update_cart_item", "NOT_IN_CART", dish_id=other.id, quantity=1)


async def test_eta(user):
    u = await user()
    await u.ok("add_to_cart", dish_id="D0001")
    cart = await u.ok("add_to_cart", dish_id="D0004")
    travel = catalog.travel_minutes(RESTAURANTS["R001"], *catalog.CITY_CENTRES["Bengaluru"])
    assert cart["eta_minutes"] == travel + max(DISHES["D0001"].prep_minutes, DISHES["D0004"].prep_minutes)


async def test_lifecycle_and_cancel(user):
    u = await user()
    oid = (await place(u, "D0001"))["order_id"]
    for age, status in [(0, "PLACED"), (25, "ACCEPTED"), (70, "PREPARING"), (160, "OUT_FOR_DELIVERY"), (301, "DELIVERED")]:
        await pool().execute("UPDATE orders SET placed_at = now() - $2 * interval '1 second' WHERE id = $1", oid, age)
        assert (await u.ok("track_order"))["status"] == status
    await u.refused("cancel_order", "CANNOT_CANCEL", order_id=oid)
    oid = (await place(u, "D0001"))["order_id"]
    assert (await u.ok("cancel_order"))["status"] == "CANCELLED"
    assert (await u.ok("track_order", order_id=oid))["status"] == "CANCELLED"
    await u.refused("cancel_order", "CANNOT_CANCEL", order_id=oid)


async def test_eval_token_validation(url):
    async with httpx.AsyncClient(base_url=url) as c:
        assert (await c.post("/api/eval/token", json={"diet": "Vegetarian", "allergens": ["Peanuts"], "city": "bangalore", "budget": 500})).status_code == 200
        assert (await c.post("/api/eval/token", json={"diet": "veg", "allergens": ["kryptonite"], "city": "Pune"})).status_code == 422
        assert (await c.post("/api/eval/token", json={"diet": "veg", "allergens": [], "city": "Paris"})).status_code == 422


async def test_type_filter_never_widens_the_diet(user):
    async def types(u, wanted):
        r = await u.http.get("/api/restaurants", params={"veg_type": wanted, "limit": 20})
        assert r.status_code == 200, r.text
        return {d["veg_type"] for h in r.json()["restaurants"] for d in h["matching_dishes"]}
    anyone = await user()
    for t in ("veg", "egg", "nonveg"):
        assert await types(anyone, t) == {t}
    assert await types(await user(diet="veg"), "nonveg") == set()
    jain = (await anyone.http.get("/api/restaurants", params={"veg_type": "jain", "limit": 20})).json()["restaurants"]
    assert jain and all(DISHES[d["dish_id"]].jain_friendly for h in jain for d in h["matching_dishes"])
    assert (await anyone.http.get("/api/restaurants", params={"veg_type": "fish"})).status_code == 422


async def test_most_ordered_counts_real_uncancelled_orders(user):
    dish = pick("Bengaluru", veg_type="veg")
    menu = f"/api/restaurants/{dish.restaurant_id}/menu"
    u = await user()

    async def times():
        return (await u.http.get(menu)).json()["times_ordered"].get(dish.id, 0)
    await place(u, dish.id, 2)
    assert await times() == 0  # test accounts do not make a dish popular
    await pool().execute("UPDATE users SET is_eval = false WHERE id = (SELECT max(user_id) FROM orders)")
    assert await times() == 1  # one order, however many portions
    await u.ok("cancel_order")
    assert await times() == 0
