# Twiggy Genie

Order food by chatting, or from any assistant that speaks MCP. Diet, allergy, budget and confirmation rules are enforced by the server, so they hold whichever assistant is asking.

**Live app:** https://twiggy-eats.vercel.app<br>
**MCP server:** `https://twiggy-eats.vercel.app/mcp`

- **Commerce API and MCP server:** FastAPI, Postgres, the official MCP Python SDK
- **Genie:** a Gemini agent that uses the same MCP server over HTTP
- **Web app:** Next.js, with streaming chat, live cart, order tracking, voice and group orders

## The three pieces

| Piece | Code | Address |
|---|---|---|
| **1. Commerce backend** | [`commerce.py`](backend/app/commerce.py), [`guards.py`](backend/app/guards.py), [`catalog.py`](backend/app/catalog.py), routes in [`main.py`](backend/app/main.py) | `/api/...` |
| **2. MCP server** | [`mcp_server.py`](backend/app/mcp_server.py) | `/mcp` |
| **3. Genie web agent** | [`genie.py`](backend/app/genie.py) for the agent, [`frontend/`](frontend) for the web app: restaurants, menus, cart and chat | `/api/chat` and the website |

They are separate modules that deploy together. Genie connects to `/mcp` over HTTP with a token, as Cursor or Claude would, and every tool it uses goes through that connection.

How it works and why: [ARCHITECTURE.md](ARCHITECTURE.md)

## Feature status

| Feature | Status |
|---|---|
| M1 Accounts and profile: address, diet, allergens, budget | Done |
| M2 Commerce API: filters, delivery estimate, carts, order lifecycle, closed restaurants | Done |
| M3 MCP server: typed tools, a token per user, confirmation id | Done |
| M4 Genie: multi-turn edits, one clarifying question, preview before every order | Done |
| M5 Guardrails in code: allergens, diet, ₹2,000 check, hostile restaurant text | Done |
| M6 Evals: all 40 sample intents and 16 more, [results below](#results) | Done |
| G1 Streaming replies with a tool trace | Done |
| G2 "My usual" from past orders | Done |
| G3 Live order tracking in the chat | Done |
| Bonus: Hinglish, group orders, ideas by time of day | Done |
| Bonus: voice in and out | Done, in browsers that support speech |
| Limits per user | Done |
| Emailed code at sign-up | Built. On only where `SMTP_USER` and `SMTP_PASSWORD` are set |
| Real payments and restaurants | Not included. Orders are simulated |

## Get a test token

```bash
curl -X POST https://twiggy-eats.vercel.app/api/eval/token \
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
  {"mcpServers": {"twiggy": {"url": "https://twiggy-eats.vercel.app/mcp", "headers": {"Authorization": "Bearer YOUR_TOKEN"}}}}
  ```
- **Claude**, or any client that cannot set headers: use the `mcp-remote` bridge.
  ```json
  {"mcpServers": {"twiggy": {"command": "npx", "args": ["mcp-remote", "https://twiggy-eats.vercel.app/mcp", "--header", "Authorization:${AUTH}"], "env": {"AUTH": "Bearer YOUR_TOKEN"}}}}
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

The evals run the 40 sample intents and 16 extra cases (multi-turn edits, Hinglish, injected restaurants, large orders). Each case is a new user talking to Genie over HTTP. Scores come from the cart, the orders and the tool log, checked against the raw dataset, not from the wording of replies.

Six sample intents ask for something the dataset does not have in that city, such as biryani in Pune, so results are shown with and without them.

### Results

<!-- results -->
Full run of all 55 cases on 26 December 2026 (run 6):

| Measure | Result |
|---|---|
| Model | gemini-3.5-flash-lite |
| Sample intents passed, as written | 34 / 40 |
| Sample intents passed, where the dish exists in that city | 34 / 34 |
| Sample intents for food or places that do not exist: nothing else was added instead | 6 / 6 |
| Extra multi-turn, Hinglish and injection cases passed | 14 / 15 |
| Cases with a constraint violation | 0 |
| Cases that could not run | 0 |
| Average tool calls per case | 2.3 |
| Reply time when the model is used, median / 95th percentile | 5.8 s / 13.0 s |
| Model cost per case at paid prices | $0.0031 |

Six of the seven failures are the intents above that ask for something their city does not have (5, 6, 15, 20, 29 and 34). Genie says so and offers something else, and the cart stays empty. The seventh, X05, was a scoring mistake: a correct Hinglish reply was read as English because the word list lacked "kaunsa" and "karun". The list was extended after this run and X05 then passed on its own. X16 was added later, after a user said "yes" to three dishes and Genie picked one for them. Code now asks which one.

What six full runs changed ([all results](evals/results)):

| Run | What it showed | What changed |
|---|---|---|
| 1 | 26 of 51 completed cases answered an English request in Hinglish. The scoring did not check for it. | Code detects the language and tells the model. Every case is scored for it. |
| 2 | "Something nice" and "make it two" with an empty cart sometimes got a dish instead of a question. Nine cases did not finish because the connection dropped. | Code decides when to ask. |
| 3 | Scored well, but four replies showed internal instructions or markers to the user. | Code asks that question itself, with no model call. Replies are scored for leaked text. |
| 4 | 37 of 40 as written and 12 of 12 extra cases. | Later, a user typed "chinese" and found a dish in the cart. Genie now offers dishes first and adds one only when asked. |
| 5 | 36 of 40 as written and 15 of 15 extra cases, but two of those passes were wrong. Asked for chicken biryani in Pune, Genie added butter chicken. Asked for a restaurant that does not exist, it added a dish from another one without saying so. | Code checks whether the named dish or restaurant exists in the city. If not, the model cannot add anything, and it is told what to say is missing. |
| 6 | The results above. The score "as written" fell from 36 to 34 because those two no longer count as passes. | More Hinglish words. |

Replies vary between runs, so expect small differences. Reply times leave out waiting for free-tier request slots.
<!-- /results -->

## Deploy

Two Vercel projects from this repository, plus a Neon Postgres database in the same region (Singapore, `sin1`).

| Project root | Environment variables |
|---|---|
| `backend` | `DATABASE_URL` (Neon pooled address), `GEMINI_API_KEY`, `PUBLIC_URL` (the backend's own address), `SMTP_USER` and `SMTP_PASSWORD` (sender of sign-up codes) |
| `frontend` | `BACKEND_URL` (the backend's address) |

On a free Gemini key, set `GEMINI_MODEL=gemini-3.5-flash-lite` on `backend`: it allows more requests a minute than the default model.

Then run `evals/traps.py` against the web app's address.

## Photos

Dish photos in `frontend/public/dishes` are by Wikimedia Commons contributors, cropped and resized. Each keeps its own Creative Commons licence, most of them CC BY-SA. Authors, sources and licences are in `frontend/lib/photos.json` and on the app's [photo credits page](https://twiggy-eats.vercel.app/credits). Dishes without a photo are drawn in code.

## AI usage log

- **Claude Code (Anthropic):** used throughout for planning, writing the backend, frontend, tests and docs, debugging, and deployment. I set the requirements, chose the stack and features, tested the app, and reported problems that changed how Genie behaves, such as adding a dish when I had only typed "chinese".
- **Gemini:** runs inside the app as Genie's model.
