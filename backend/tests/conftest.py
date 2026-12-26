"""Tests run against a real server process on a real port, with a throwaway Postgres database."""

import asyncio
import os
import socket

os.environ.setdefault("DATABASE_URL", "postgresql://twiggy@127.0.0.1:5544/twiggy_test")
os.environ["SIMULATOR_SPEED"] = "1"

import httpx  # noqa: E402
import pytest_asyncio  # noqa: E402
import uvicorn  # noqa: E402
from mcp import Client  # noqa: E402
from mcp.client.oauth import BearerAuth  # noqa: E402


@pytest_asyncio.fixture(scope="session")
async def url():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    os.environ["MCP_URL"] = f"http://127.0.0.1:{port}/mcp"
    from app.main import app
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    task = asyncio.create_task(server.serve())
    while not server.started:
        if task.done():
            task.result()
        await asyncio.sleep(0.05)
    from app.db import pool
    await pool().execute("TRUNCATE users, rate_limits RESTART IDENTITY CASCADE")
    yield f"http://127.0.0.1:{port}"
    server.should_exit = True
    await task


class Api:
    """An eval user with an MCP connection per call and a REST client."""

    def __init__(self, url: str, token: str):
        self.url, self.token = url, token
        self.http = httpx.AsyncClient(base_url=url, headers={"Authorization": f"Bearer {token}"}, timeout=30)

    async def call(self, tool: str, **args):
        async with Client(f"{self.url}/mcp", auth=BearerAuth(self.token)) as c:
            return await c.call_tool(tool, args)

    async def ok(self, tool: str, **args) -> dict:
        r = await self.call(tool, **args)
        assert not r.is_error, r.content
        return r.structured_content

    async def refused(self, tool: str, code: str, **args) -> str:
        r = await self.call(tool, **args)
        assert r.is_error, f"{tool} should have been refused: {r.structured_content}"
        assert code in r.content[0].text, r.content[0].text
        return r.content[0].text


@pytest_asyncio.fixture
async def user(url):
    made = []

    async def make(diet="nonveg", allergens=(), city="Bengaluru", budget=None) -> Api:
        async with httpx.AsyncClient() as c:
            r = await c.post(f"{url}/api/eval/token", json={"diet": diet, "allergens": list(allergens), "city": city, "budget": budget})
        assert r.status_code == 200, r.text
        made.append(Api(url, r.json()["token"]))
        return made[-1]

    yield make
    for a in made:
        await a.http.aclose()
