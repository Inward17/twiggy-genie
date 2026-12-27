"""Users, passwords and bearer tokens."""

import asyncio
import hashlib
import secrets
from dataclasses import dataclass

import asyncpg
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError

from .catalog import CITY_CENTRES, distance_km
from .db import pool
from .guards import Refusal, Rules, normalise_allergens, normalise_city, normalise_diet

_hasher = PasswordHasher()
_DUMMY_HASH = _hasher.hash(secrets.token_hex(16))
MAX_KM_FROM_CENTRE = 30
TTL_DAYS = {"session": 14, "mcp": 90, "eval": 7}


@dataclass(frozen=True)
class User:
    id: int
    email: str | None
    city: str
    address: str
    lat: float
    lng: float
    diet: str
    allergens: tuple[str, ...]
    budget: int | None
    is_eval: bool

    @property
    def rules(self) -> Rules:
        return Rules(frozenset([self.diet]), frozenset(self.allergens))


_COLUMNS = "u.id, u.email, u.city, u.address, u.lat, u.lng, u.diet, u.allergens, u.budget, u.is_eval"


def _user(row) -> User:
    return User(**{**dict(row), "allergens": tuple(row["allergens"])})


def sha(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def clean_profile(*, city: str, diet: str, allergens, budget: int | None, address: str | None = None,
                  lat: float | None = None, lng: float | None = None) -> dict:
    city = normalise_city(city)
    centre = CITY_CENTRES[city]
    if lat is None or lng is None:
        lat, lng = centre
    elif distance_km(lat, lng, *centre) > MAX_KM_FROM_CENTRE:
        raise Refusal("OUTSIDE_DELIVERY_AREA", f"That location is too far from {city}.")
    address = " ".join((address or "").split())[:200] or f"City centre, {city}"
    return dict(city=city, address=address, lat=lat, lng=lng, diet=normalise_diet(diet),
                allergens=sorted(normalise_allergens(allergens)), budget=budget)


async def create_user(profile: dict, email: str | None = None, password: str | None = None, is_eval: bool = False,
                      verified: bool = True) -> int:
    password_hash = await asyncio.to_thread(_hasher.hash, password) if password else None
    email = email.strip().lower() if email else None
    async with pool().acquire() as conn, conn.transaction():
        # An unproven sign-up must not lock the real owner out of their address.
        await conn.execute("DELETE FROM users WHERE email = $1 AND NOT verified", email)
        try:
            uid = await conn.fetchval(
                "INSERT INTO users (email, password_hash, city, address, lat, lng, diet, allergens, budget, is_eval, verified) "
                "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id",
                email, password_hash, profile["city"], profile["address"], profile["lat"],
                profile["lng"], profile["diet"], profile["allergens"], profile["budget"], is_eval, verified)
        except asyncpg.UniqueViolationError:
            raise Refusal("EMAIL_TAKEN", "An account with this email already exists.") from None
        await conn.execute("INSERT INTO carts (user_id) VALUES ($1)", uid)
    return uid


async def update_profile(user_id: int, profile: dict) -> None:
    await pool().execute(
        "UPDATE users SET city=$2, address=$3, lat=$4, lng=$5, diet=$6, allergens=$7, budget=$8 WHERE id=$1",
        user_id, *(profile[k] for k in ("city", "address", "lat", "lng", "diet", "allergens", "budget")))


async def check_login(email: str, password: str) -> tuple[int, bool]:
    """The user's id, and whether their email is verified."""
    row = await pool().fetchrow("SELECT id, password_hash, verified FROM users WHERE email = $1", email.strip().lower())
    try:  # verify against a dummy hash too, so timing does not reveal which emails exist
        await asyncio.to_thread(_hasher.verify, row["password_hash"] if row else _DUMMY_HASH, password)
    except VerificationError:
        row = None
    if not row:
        raise Refusal("BAD_LOGIN", "Email or password is incorrect.")
    return row["id"], row["verified"]


async def issue_token(user_id: int, kind: str, label: str = "", minutes: int | None = None) -> str:
    token = f"twg_{kind}_{secrets.token_urlsafe(32)}"
    await pool().execute(
        "INSERT INTO tokens (hash, user_id, kind, label, expires_at) VALUES ($1,$2,$3,$4, now() + $5 * interval '1 minute')",
        sha(token), user_id, kind, label[:40], minutes or TTL_DAYS[kind] * 1440)
    return token


async def user_for_token(token: str, kinds: tuple[str, ...]) -> User | None:
    row = await pool().fetchrow(
        f"SELECT {_COLUMNS} FROM tokens t JOIN users u ON u.id = t.user_id "
        "WHERE t.hash = $1 AND t.kind = ANY($2) AND t.expires_at > now()", sha(token), list(kinds))
    return _user(row) if row else None


async def load_user(user_id: int, conn=None) -> User:
    return _user(await (conn or pool()).fetchrow(f"SELECT {_COLUMNS} FROM users u WHERE u.id = $1", user_id))
