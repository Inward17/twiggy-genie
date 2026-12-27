import json
import os
import re
import time
from pathlib import Path

import asyncpg

from .guards import Refusal

_pool: asyncpg.Pool | None = None
PER_USER_PER_MINUTE = int(os.getenv("PER_USER_PER_MINUTE", "120"))  # counted apart for the API and for MCP tool calls


async def _init(conn: asyncpg.Connection) -> None:
    await conn.set_type_codec("jsonb", encoder=json.dumps, decoder=json.loads, schema="pg_catalog")


async def connect() -> None:
    global _pool
    # statement_cache_size=0: Neon's pooler (pgbouncer) cannot keep prepared statements.
    # asyncpg sends unknown address options to the server, which rejects channel_binding from Neon's copy button.
    url = re.sub(r"channel_binding=\w+&?", "", os.environ["DATABASE_URL"]).rstrip("?&")
    _pool = await asyncpg.create_pool(url, min_size=0, max_size=int(os.getenv("DB_POOL_SIZE", "8")),
                                      statement_cache_size=0, init=_init, command_timeout=20)
    schema = (Path(__file__).resolve().parent.parent / "schema.sql").read_text(encoding="utf-8")
    async with _pool.acquire() as conn, conn.transaction():
        await conn.execute("SELECT pg_advisory_xact_lock(724001)")
        await conn.execute(schema)


async def disconnect() -> None:
    if _pool:
        await _pool.close()


def pool() -> asyncpg.Pool:
    assert _pool, "database is not connected"
    return _pool


async def rate_limit(key: str, limit: int, seconds: int) -> None:
    """Fixed-window counter in Postgres, because serverless instances share no memory."""
    bucket = int(time.time()) // seconds
    count = await pool().fetchval(
        "INSERT INTO rate_limits (key, bucket) VALUES ($1, $2) "
        "ON CONFLICT (key, bucket) DO UPDATE SET count = rate_limits.count + 1 RETURNING count",
        f"{key}:{seconds}", bucket)
    if count == 1:  # first hit in a window tidies this key's old windows
        await pool().execute("DELETE FROM rate_limits WHERE key = $1 AND bucket < $2", f"{key}:{seconds}", bucket)
    if count > limit:
        raise Refusal("RATE_LIMITED", "Too many requests. Please wait a moment and try again.")
