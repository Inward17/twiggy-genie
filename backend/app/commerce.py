"""Cart, preview, order and tracking. The only module that writes carts and orders.

REST routes, MCP tools and group orders all come through here, and every change is checked by
guards.py inside the same transaction.
"""

import os
import secrets
from datetime import datetime, timedelta

from pydantic import BaseModel, Field

from . import catalog, guards
from .auth import User, load_user
from .db import pool
from .guards import Refusal, Rules

CONFIRMATION_MINUTES = int(os.getenv("CONFIRMATION_MINUTES", "10"))

# Demo clock: seconds after placing at which each status starts.
_SPEED = float(os.getenv("SIMULATOR_SPEED", "1"))
TIMELINE = [("PLACED", 0), ("ACCEPTED", 20 / _SPEED), ("PREPARING", 60 / _SPEED),
            ("OUT_FOR_DELIVERY", 150 / _SPEED), ("DELIVERED", 300 / _SPEED)]
CANCEL_BEFORE = dict(TIMELINE)["PREPARING"]


class CartItem(BaseModel):
    dish_id: str
    name: str
    quantity: int
    unit_price: int
    line_total: int
    spice_level: int
    veg_type: str
    allergens: list[str]
    added_by_guest: int | None = Field(None, description="Guest number in a group order; null for the account owner")


class Cart(BaseModel):
    restaurant_id: str | None
    restaurant_name: str | None
    items: list[CartItem]
    total: int = Field(description="Rupees. Sum of the items; there are no extra fees or taxes")
    eta_minutes: int | None
    version: int
    extra_rules: list[str] = Field(description="Rules stated in chat that apply on top of the profile")
    warnings: list[str]


class Preview(BaseModel):
    confirmation_id: str = Field(description="Pass to place_order after the user says yes")
    expires_at: datetime
    cart: Cart
    deliver_to: str
    needs_acknowledgement: list[str] = Field(description="If not empty, ask the user a second time about these before ordering")


class StatusStep(BaseModel):
    status: str
    at: datetime
    reached: bool


class Order(BaseModel):
    order_id: str
    status: str
    restaurant_id: str
    restaurant_name: str
    items: list[CartItem]
    total: int
    deliver_to: str
    eta_minutes: int
    placed_at: datetime
    can_cancel: bool
    timeline: list[StatusStep]


# --- loading ------------------------------------------------------------------------------------

async def _lock_cart(conn, user_id: int):
    return await conn.fetchrow("SELECT * FROM carts WHERE user_id = $1 FOR UPDATE", user_id)


async def _items(conn, user_id: int):
    return await conn.fetch(
        "SELECT i.dish_id, i.quantity, i.member_id, m.diet, m.allergens, "
        "(SELECT count(*) FROM group_members g WHERE g.group_id = m.group_id AND g.id <= m.id) AS guest "  # stable number
        "FROM cart_items i "
        "LEFT JOIN group_members m ON m.id = i.member_id WHERE i.user_id = $1 ORDER BY i.id", user_id)


def _rules(user: User, cart) -> Rules:
    return user.rules.tighten(cart["diets"], cart["allergens"], cart["max_total"])


def _item_rules(rules: Rules, item) -> Rules:
    return rules.tighten([item["diet"]], item["allergens"]) if item["member_id"] else rules


def _view(user: User, cart, items) -> Cart:
    rules, lines, warnings = _rules(user, cart), [], []
    for it in items:
        d = catalog.DISHES[it["dish_id"]]
        guest = it["guest"] or None
        lines.append(CartItem(dish_id=d.id, name=d.name, quantity=it["quantity"], unit_price=d.price,
                              line_total=d.price * it["quantity"], spice_level=d.spice_level, veg_type=d.veg_type,
                              allergens=sorted(guards.effective_allergens(d)), added_by_guest=guest))
        warnings += [f"{d.name} {b.reason}. Remove it before ordering." for b in guards.dish_blocks(d, _item_rules(rules, it))]
    total = sum(line.line_total for line in lines)
    r = catalog.RESTAURANTS.get(cart["restaurant_id"]) if lines else None
    eta = catalog.travel_minutes(r, user.lat, user.lng) + max(catalog.DISHES[i.dish_id].prep_minutes for i in lines) if r else None
    if rules.max_total is not None and total > rules.max_total:
        warnings.append(f"Total ₹{total} is above the ₹{rules.max_total} maximum the user stated.")
    warnings += guards.acknowledgements(total, user.budget)
    extra = [f"diet: {d}" for d in sorted(cart["diets"])] + [f"avoid: {a}" for a in sorted(cart["allergens"])]
    if cart["max_total"] is not None:
        extra.append(f"maximum total: ₹{cart['max_total']}")
    return Cart(restaurant_id=r and r.id, restaurant_name=r and r.name, items=lines, total=total, eta_minutes=eta,
                version=cart["version"], extra_rules=extra, warnings=warnings)


def _check_cart(user: User, cart, items) -> Cart:
    """Run every rule on the whole cart. Raises on the first violation."""
    if not items:
        raise Refusal("CART_EMPTY", "The cart is empty.")
    rules = _rules(user, cart)
    guards.check_restaurant(catalog.get_restaurant(cart["restaurant_id"]), user.city)
    for it in items:
        dish = catalog.get_dish(it["dish_id"])
        guards.check_quantity(it["quantity"])
        guards.check_dish(dish, _item_rules(rules, it))
        if dish.restaurant_id != cart["restaurant_id"]:
            raise Refusal("DIFFERENT_RESTAURANT", "All dishes must come from one restaurant.")
    view = _view(user, cart, items)
    guards.check_stated_max(view.total, rules)
    return view


async def _bump(conn, user_id: int, restaurant_id: str | None):
    return await conn.fetchrow("UPDATE carts SET version = version + 1, restaurant_id = $2, updated_at = now() "
                               "WHERE user_id = $1 RETURNING *", user_id, restaurant_id)


# --- cart ---------------------------------------------------------------------------------------

async def remember_rules(user_id: int, avoid_allergens=(), diet: str | None = None, max_total: int | None = None) -> None:
    """Store rules the user stated in chat. Committed on its own, so an allergy sticks even if the
    add that carried it is refused. Diet and allergens only accumulate; max_total 0 removes the cap."""
    allergens = sorted(guards.normalise_allergens(avoid_allergens))
    diets = [guards.normalise_diet(diet)] if diet else []
    if not (allergens or diets or max_total is not None):
        return
    if max_total is not None and max_total < 0:
        raise Refusal("INVALID_MAX_TOTAL", "max_total must be 0 or more.")
    await pool().execute(
        "UPDATE carts SET version = version + 1, updated_at = now(), "
        "allergens = ARRAY(SELECT DISTINCT unnest(allergens || $2::text[])), "
        "diets = ARRAY(SELECT DISTINCT unnest(diets || $3::text[])), "
        "max_total = CASE WHEN $4::int IS NULL THEN max_total WHEN $4 = 0 THEN NULL ELSE $4 END WHERE user_id = $1",
        user_id, allergens, diets, max_total)


async def current_rules(user: User) -> Rules:
    return _rules(user, await pool().fetchrow("SELECT * FROM carts WHERE user_id = $1", user.id))


async def view_cart(user_id: int) -> Cart:
    async with pool().acquire() as conn, conn.transaction(isolation="repeatable_read"):
        user = await load_user(user_id, conn)
        cart = await conn.fetchrow("SELECT * FROM carts WHERE user_id = $1", user_id)
        return _view(user, cart, await _items(conn, user_id))


async def add_to_cart(user_id: int, dish_id: str, quantity: int = 1, replace_cart: bool = False,
                      member_id: int | None = None) -> Cart:
    dish = catalog.get_dish(dish_id)
    guards.check_quantity(quantity)
    async with pool().acquire() as conn, conn.transaction():
        cart = await _lock_cart(conn, user_id)
        user = await load_user(user_id, conn)
        guards.check_restaurant(catalog.RESTAURANTS[dish.restaurant_id], user.city)
        items = await _items(conn, user_id)
        if items and cart["restaurant_id"] != dish.restaurant_id:
            if not replace_cart:
                current = catalog.RESTAURANTS[cart["restaurant_id"]]
                raise Refusal("DIFFERENT_RESTAURANT", f"The cart has items from {current.name}. An order can only come from one "
                              "restaurant. Ask the user, then retry with replace_cart=true to start a new cart.")
            await conn.execute("DELETE FROM cart_items WHERE user_id = $1", user_id)
        await conn.execute("INSERT INTO cart_items (user_id, dish_id, quantity, member_id) VALUES ($1,$2,$3,$4) "
                           "ON CONFLICT (user_id, dish_id, member_id) DO UPDATE SET quantity = cart_items.quantity + $3",
                           user_id, dish.id, quantity, member_id)
        cart = await _bump(conn, user_id, dish.restaurant_id)
        return _check_cart(user, cart, await _items(conn, user_id))  # a refusal rolls the insert back


async def update_cart_item(user_id: int, dish_id: str, quantity: int, member_id: int | None = None,
                           any_member: bool = False, guest: int | None = None) -> Cart:
    """Set a dish's quantity; 0 removes it. The owner may remove one guest's portion (guest) or everyone's (any_member)."""
    dish = catalog.get_dish(dish_id)
    if quantity != 0:
        guards.check_quantity(quantity)
    async with pool().acquire() as conn, conn.transaction():
        cart = await _lock_cart(conn, user_id)
        user = await load_user(user_id, conn)
        if guest:
            member_id = next((i["member_id"] for i in await _items(conn, user_id) if i["guest"] == guest), 0)  # 0 matches no row
        if quantity == 0:
            changed = await conn.execute("DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2 "
                                         "AND ($4 OR member_id IS NOT DISTINCT FROM $3)", user_id, dish.id, member_id, any_member)
        else:
            changed = await conn.execute("UPDATE cart_items SET quantity = $3 WHERE user_id = $1 AND dish_id = $2 "
                                         "AND member_id IS NOT DISTINCT FROM $4", user_id, dish.id, quantity, member_id)
        if changed.endswith(" 0"):
            raise Refusal("NOT_IN_CART", f"{dish.name} ({dish.id}) is not in the cart.")
        items = await _items(conn, user_id)
        cart = await _bump(conn, user_id, cart["restaurant_id"] if items else None)
        # Removing something must always work, even while another item breaks a rule.
        return _view(user, cart, items) if quantity == 0 else _check_cart(user, cart, items)


async def clear_cart(user_id: int, conn=None) -> None:
    """Empty the cart and forget rules stated in chat. The profile still applies."""
    async def run(c):
        await c.execute("DELETE FROM cart_items WHERE user_id = $1", user_id)
        await c.execute("UPDATE carts SET version = version + 1, restaurant_id = NULL, diets = '{}', allergens = '{}', "
                        "max_total = NULL, updated_at = now() WHERE user_id = $1", user_id)
    if conn:
        return await run(conn)
    async with pool().acquire() as c, c.transaction():
        await _lock_cart(c, user_id)
        await run(c)


# --- preview and order --------------------------------------------------------------------------

async def preview_order(user_id: int) -> Preview:
    async with pool().acquire() as conn, conn.transaction():
        cart = await _lock_cart(conn, user_id)
        user = await load_user(user_id, conn)
        view = _check_cart(user, cart, await _items(conn, user_id))
        cid = f"cnf_{secrets.token_urlsafe(18)}"
        expires = await conn.fetchval(
            "INSERT INTO confirmations (id, user_id, cart_version, total, address, expires_at) "
            "VALUES ($1,$2,$3,$4,$5, now() + $6 * interval '1 minute') RETURNING expires_at",
            cid, user_id, cart["version"], view.total, user.address, CONFIRMATION_MINUTES)
    return Preview(confirmation_id=cid, expires_at=expires, cart=view, deliver_to=user.address,
                   needs_acknowledgement=guards.acknowledgements(view.total, user.budget))


async def place_order(user_id: int, confirmation_id: str, acknowledge_over_limit: bool = False) -> Order:
    async with pool().acquire() as conn, conn.transaction():
        cart = await _lock_cart(conn, user_id)  # serialises concurrent calls for this user
        user = await load_user(user_id, conn)
        conf = await conn.fetchrow("SELECT *, expires_at <= now() AS expired FROM confirmations WHERE id = $1 AND user_id = $2",
                                   str(confirmation_id), user_id)
        if not conf:
            raise Refusal("CONFIRMATION_INVALID", "Unknown confirmation id. Call preview_order, show the user the preview, "
                          "and use the id it returns once they say yes.")
        if conf["order_id"]:
            raise Refusal("CONFIRMATION_USED", f"This confirmation already placed order {conf['order_id']}. Nothing was ordered again.",
                          order_id=conf["order_id"])
        if conf["expired"]:
            raise Refusal("CONFIRMATION_EXPIRED", "This confirmation has expired. Call preview_order again.")
        if conf["cart_version"] != cart["version"] or conf["address"] != user.address:
            raise Refusal("CONFIRMATION_STALE", "The cart or address changed after the preview. Call preview_order again.")
        items = await _items(conn, user_id)
        view = _check_cart(user, cart, items)
        if view.total != conf["total"]:
            raise Refusal("CONFIRMATION_STALE", "The total changed after the preview. Call preview_order again.")
        if (reasons := guards.acknowledgements(view.total, user.budget)) and not acknowledge_over_limit:
            raise Refusal("ACKNOWLEDGEMENT_REQUIRED", " ".join(reasons) + " Ask the user again, naming the amount. If they agree, "
                          "call place_order with the same confirmation id and acknowledge_over_limit=true.")
        oid = f"ord_{secrets.token_hex(6)}"
        row = await conn.fetchrow(
            "INSERT INTO orders (id, user_id, restaurant_id, items, total, address, eta_minutes) "
            "VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *, now() AS now",
            oid, user_id, view.restaurant_id, [i.model_dump() for i in view.items], view.total, user.address, view.eta_minutes)
        await conn.execute("UPDATE confirmations SET order_id = $2 WHERE id = $1", conf["id"], oid)
        await clear_cart(user_id, conn)
        return _order(row)


def _order(row) -> Order:
    """Status is worked out from the clock, so there is no background worker to lose."""
    end = row["cancelled_at"] or row["now"]
    elapsed = (end - row["placed_at"]).total_seconds()
    status = "CANCELLED" if row["cancelled_at"] else [s for s, t in TIMELINE if elapsed >= t][-1]
    steps = [StatusStep(status=s, at=row["placed_at"] + timedelta(seconds=t), reached=elapsed >= t) for s, t in TIMELINE]
    if row["cancelled_at"]:
        steps = [s for s in steps if s.reached] + [StatusStep(status="CANCELLED", at=row["cancelled_at"], reached=True)]
    return Order(order_id=row["id"], status=status, restaurant_id=row["restaurant_id"],
                 restaurant_name=catalog.RESTAURANTS[row["restaurant_id"]].name, items=row["items"], total=row["total"],
                 deliver_to=row["address"], eta_minutes=row["eta_minutes"], placed_at=row["placed_at"],
                 can_cancel=status in ("PLACED", "ACCEPTED"), timeline=steps)


async def track_order(user_id: int, order_id: str | None = None) -> Order:
    row = await pool().fetchrow(
        "SELECT *, now() AS now FROM orders WHERE user_id = $1 AND ($2::text IS NULL OR id = $2) ORDER BY placed_at DESC LIMIT 1",
        user_id, order_id)
    if not row:
        raise Refusal("ORDER_NOT_FOUND", "No such order for this user.")
    return _order(row)


async def cancel_order(user_id: int, order_id: str | None = None) -> Order:
    order = await track_order(user_id, order_id)
    row = await pool().fetchrow(  # the time check is part of the update, so it cannot race the kitchen
        "UPDATE orders SET cancelled_at = now() WHERE id = $1 AND user_id = $2 AND cancelled_at IS NULL "
        "AND placed_at > now() - $3 * interval '1 second' RETURNING *, now() AS now", order.order_id, user_id, CANCEL_BEFORE)
    if not row:
        raise Refusal("CANNOT_CANCEL", f"Order {order.order_id} can no longer be cancelled. Its status is {order.status}.")
    return _order(row)


async def times_ordered(restaurant_id: str) -> dict[str, int]:
    """How many orders by real customers included each dish. Test accounts and cancelled orders do not count."""
    # ponytail: counts on every menu view. Add an index on orders.restaurant_id if the table grows large.
    rows = await pool().fetch("SELECT i->>'dish_id' AS dish, count(DISTINCT o.id) AS n FROM orders o JOIN users u ON u.id = o.user_id, "
                              "jsonb_array_elements(o.items) i WHERE o.restaurant_id = $1 AND o.cancelled_at IS NULL AND NOT u.is_eval "
                              "GROUP BY 1", restaurant_id)
    return {r["dish"]: r["n"] for r in rows}


async def past_orders(user_id: int, restaurant: str | None = None, limit: int = 5, cancelled: bool = False) -> list[Order]:
    rows = await pool().fetch("SELECT *, now() AS now FROM orders WHERE user_id = $1 AND ($2 OR cancelled_at IS NULL) "
                              "ORDER BY placed_at DESC LIMIT 50", user_id, cancelled)
    orders = [_order(r) for r in rows]
    if restaurant:
        orders = [o for o in orders if restaurant.lower() in o.restaurant_name.lower() or restaurant.upper() == o.restaurant_id]
    return orders[:max(1, min(limit, 20))]
