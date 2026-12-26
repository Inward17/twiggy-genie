# Twiggy Genie

Order food by chatting, or from any assistant that speaks MCP. Diet, allergy, budget and confirmation rules are enforced by the server, so they hold whichever assistant is asking.

- **Commerce API and MCP server:** FastAPI, Postgres, the official MCP Python SDK
- **Genie:** a Gemini agent that uses the same MCP server over HTTP
- **Web app:** Next.js, with streaming chat, live cart, order tracking, voice and group orders

How it works and why: [ARCHITECTURE.md](ARCHITECTURE.md)

## Get a test token

```bash
curl -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":400}'
```

This returns `{"token": "..."}`. Use it as `Authorization: Bearer <token>` on `/mcp` or on any `/api` route. Each call creates a new, separate user. Tokens last 7 days.

| Field | Values |
|---|---|
| `diet` | `veg`, `eggetarian`, `jain`, `nonveg` |
| `allergens` | `peanut`, `tree_nut`, `dairy`, `gluten`, `egg`, `soy`, `shellfish`, `fish` |
| `city` | Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune |
| `budget` | rupees, or `null` |

## Run it locally

You need [uv](https://docs.astral.sh/uv/), Node 20.9 or newer, and Postgres 15 or newer.

```bash
docker run -d --name twiggy-db -p 5432:5432 -e POSTGRES_USER=twiggy -e POSTGRES_PASSWORD=twiggy postgres:17
cp .env.example .env      # set DATABASE_URL=postgresql://twiggy:twiggy@localhost:5432/twiggy and GEMINI_API_KEY

cd backend && uv run --env-file ../.env uvicorn app.main:app --port 8000
cd frontend && npm install && npm run dev      # in a second terminal
```

Open http://localhost:3000. Tables are created on first start. Without `GEMINI_API_KEY`, everything except Genie's replies works, including the MCP server.

## Connect an MCP client

The server address is `/mcp` on the web app or the backend, using Streamable HTTP. Create a personal token in **Settings**, or use a test token.

- **MCP Inspector:** `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, and add the `Authorization` header.
- **Cursor**, in `.cursor/mcp.json`:
  ```json
  {"mcpServers": {"twiggy": {"url": "http://localhost:8000/mcp", "headers": {"Authorization": "Bearer YOUR_TOKEN"}}}}
  ```
- **Claude**, or any client that cannot set headers: use the `mcp-remote` bridge.
  ```json
  {"mcpServers": {"twiggy": {"command": "npx", "args": ["mcp-remote", "http://localhost:8000/mcp", "--header", "Authorization:${AUTH}"], "env": {"AUTH": "Bearer YOUR_TOKEN"}}}}
  ```

| Tool | What it does |
|---|---|
| `search_restaurants` | Finds open restaurants and dishes that suit this user, by dish, cuisine, price, spice, rating or delivery time |
| `get_menu` | One restaurant's menu, marking what the user cannot have and why |
| `add_to_cart`, `update_cart_item`, `view_cart` | Cart changes. Unsafe dishes are refused |
| `preview_order` | Checks everything and returns a one-time `confirmation_id` |
| `place_order` | Needs that id, and an extra acknowledgement above ₹2,000 or the user's budget |
| `track_order`, `cancel_order`, `get_past_orders` | After ordering |

## Tests and evals

```bash
cd backend && DATABASE_URL=postgresql://.../twiggy_test uv run pytest -q   # clears that database
uv run --project backend evals/traps.py [URL]     # safety checks over MCP, no model
uv run --project backend evals/run.py [--base URL] [--workers 2]   # Genie, end to end
```

The evals run the 40 sample intents and 12 extra cases (multi-turn edits, Hinglish, injected restaurants, large orders). Each case is a new user talking to Genie over HTTP. Scores come from the cart, the orders and the tool log, checked against the raw dataset, not from the wording of replies.

Six sample intents ask for something the dataset does not have in that city, such as biryani in Pune, so results are shown with and without them.

### Results

<!-- results -->
Not run yet.
<!-- /results -->

## Deploy

Two Vercel projects from this repository, plus a Neon Postgres database in the same region (Singapore, `sin1`).

| Project root | Environment variables |
|---|---|
| `backend` | `DATABASE_URL` (Neon pooled address), `GEMINI_API_KEY`, `PUBLIC_URL` (the backend's own address) |
| `frontend` | `BACKEND_URL` (the backend's address) |

Then run `evals/traps.py` against the web app's address.
