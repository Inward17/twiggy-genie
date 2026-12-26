"""Group orders: friends add items to the host's cart from a shared link. Only the host can order.

Guest names are shown to people only. They never reach a tool result or the model.
"""

import re
import secrets

from fastapi import APIRouter, Header, Request
from pydantic import BaseModel, Field

from . import catalog, commerce, db, guards
from .auth import load_user, sha
from .guards import Refusal

HOURS = 3
MAX_MEMBERS = 10
MAX_GUEST_QUANTITY = 5


class JoinIn(BaseModel):
    name: str = Field(min_length=1, max_length=24)
    diet: str = Field(max_length=20)
    allergens: list[str] = Field(default_factory=list, max_length=20)


class GuestItem(BaseModel):
    dish_id: str = Field(max_length=10)
    quantity: int = Field(ge=0, le=MAX_GUEST_QUANTITY)


class GroupMember(BaseModel):
    name: str
    items: list[str]


class Group(BaseModel):
    active: bool
    members: list[GroupMember] = []


class GuestDish(BaseModel):
    dish_id: str
    name: str
    price: int
    veg_type: str
    spice_level: int
    allergens: list[str]
    allowed: bool
    quantity: int


class GuestView(BaseModel):
    name: str
    restaurant: str | None
    dishes: list[GuestDish]
    my_total: int


async def _group(link: str):
    row = await db.pool().fetchrow("SELECT * FROM group_sessions WHERE link_hash = $1 AND expires_at > now()", sha(link))
    if not row:
        raise Refusal("GROUP_NOT_FOUND", "This group link has expired or was closed by the host.")
    return row


async def _member(link: str, token: str | None):
    group = await _group(link)
    row = await db.pool().fetchrow("SELECT * FROM group_members WHERE group_id = $1 AND token_hash = $2", group["id"], sha(token or ""))
    if not row:
        raise Refusal("UNAUTHENTICATED", "Join the group order first.")
    return group, row


async def open_group(host_id: int) -> str:
    await close_group(host_id)
    link = secrets.token_urlsafe(16)
    await db.pool().execute("INSERT INTO group_sessions (host_id, link_hash, expires_at) VALUES ($1, $2, now() + $3 * interval '1 hour')",
                            host_id, sha(link), HOURS)
    return link


async def close_group(host_id: int) -> None:
    async with db.pool().acquire() as conn, conn.transaction():
        await conn.fetchrow("SELECT 1 FROM carts WHERE user_id = $1 FOR UPDATE", host_id)
        if (await conn.execute("DELETE FROM group_sessions WHERE host_id = $1", host_id)) == "DELETE 0":
            return
        left = await conn.fetchval("SELECT count(*) FROM cart_items WHERE user_id = $1", host_id)  # guests' items went with them
        await conn.execute("UPDATE carts SET version = version + 1, restaurant_id = CASE WHEN $2 THEN restaurant_id END WHERE user_id = $1",
                           host_id, left > 0)


async def describe(host_id: int) -> Group:
    rows = await db.pool().fetch(
        "SELECT m.id, m.name, i.dish_id, i.quantity FROM group_sessions g LEFT JOIN group_members m ON m.group_id = g.id "
        "LEFT JOIN cart_items i ON i.member_id = m.id WHERE g.host_id = $1 AND g.expires_at > now() ORDER BY m.id, i.id", host_id)
    members: dict[int, GroupMember] = {}
    for r in rows:
        if r["id"]:
            m = members.setdefault(r["id"], GroupMember(name=r["name"], items=[]))
            if r["dish_id"]:
                m.items.append(f"{r['quantity']} × {catalog.DISHES[r['dish_id']].name}")
    return Group(active=bool(rows), members=list(members.values()))


async def join(link: str, body: JoinIn) -> str:
    name = re.sub(r"[^\w .'-]", "", body.name).strip()
    if not name:
        raise Refusal("INVALID_NAME", "Please enter a name.")
    diet, allergens = guards.normalise_diet(body.diet), sorted(guards.normalise_allergens(body.allergens))
    token = secrets.token_urlsafe(24)
    group = await _group(link)
    async with db.pool().acquire() as conn, conn.transaction():
        await conn.fetchrow("SELECT 1 FROM group_sessions WHERE id = $1 FOR UPDATE", group["id"])
        if await conn.fetchval("SELECT count(*) FROM group_members WHERE group_id = $1", group["id"]) >= MAX_MEMBERS:
            raise Refusal("GROUP_FULL", f"A group order can have up to {MAX_MEMBERS} guests.")
        await conn.execute("INSERT INTO group_members (group_id, token_hash, name, diet, allergens) VALUES ($1,$2,$3,$4,$5)",
                           group["id"], sha(token), name, diet, allergens)
    return token


async def guest_view(link: str, token: str | None) -> GuestView:
    group, member = await _member(link, token)
    host = await load_user(group["host_id"])
    cart = await db.pool().fetchrow("SELECT * FROM carts WHERE user_id = $1", host.id)
    r = catalog.RESTAURANTS.get(cart["restaurant_id"])
    mine = {i["dish_id"]: i["quantity"] for i in await db.pool().fetch("SELECT dish_id, quantity FROM cart_items WHERE member_id = $1", member["id"])}
    rules = (await commerce.current_rules(host)).tighten([member["diet"]], member["allergens"])
    dishes = [GuestDish(dish_id=d.id, name=d.name, price=d.price, veg_type=d.veg_type, spice_level=d.spice_level,
                        allergens=sorted(guards.effective_allergens(d)), allowed=not guards.dish_blocks(d, rules), quantity=mine.get(d.id, 0))
              for d in (catalog.MENUS[r.id] if r else [])]
    return GuestView(name=member["name"], restaurant=r and r.name, dishes=dishes, my_total=sum(d.price * d.quantity for d in dishes))


async def guest_set_item(link: str, token: str | None, body: GuestItem) -> GuestView:
    group, member = await _member(link, token)
    dish = catalog.get_dish(body.dish_id)
    current = await db.pool().fetchval("SELECT quantity FROM cart_items WHERE member_id = $1 AND dish_id = $2", member["id"], dish.id)
    try:
        if current is not None:
            await commerce.update_cart_item(group["host_id"], dish.id, body.quantity, member["id"])
        elif body.quantity:
            chosen = await db.pool().fetchval("SELECT restaurant_id FROM carts WHERE user_id = $1", group["host_id"])
            if chosen != dish.restaurant_id:
                raise Refusal("DIFFERENT_RESTAURANT", "You can only add dishes from the restaurant the host picked.")
            await commerce.add_to_cart(group["host_id"], dish.id, body.quantity, member_id=member["id"])
    except Refusal as e:
        if e.code in ("ALLERGEN_BLOCKED", "DIET_BLOCKED"):  # do not reveal the host's allergies to guests
            raise Refusal(e.code, f"{dish.name} is not suitable for this group order.") from None
        raise
    return await guest_view(link, token)


guest_routes = APIRouter(prefix="/api/group/{link}")
Guest = Header(None, alias="X-Guest-Token")


@guest_routes.post("/join", status_code=201)
async def _join(link: str, body: JoinIn, request: Request) -> dict:
    await db.rate_limit(f"join:{sha(link)[:16]}", 30, 3600)
    return {"guest_token": await join(link, body)}


@guest_routes.get("")
async def _view(link: str, token: str | None = Guest) -> GuestView:
    return await guest_view(link, token)


@guest_routes.put("/items")
async def _set(link: str, body: GuestItem, token: str | None = Guest) -> GuestView:
    return await guest_set_item(link, token, body)
