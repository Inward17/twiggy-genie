# Architecture

```
Browser ── Next.js ──┬── /api ── FastAPI ── Genie ──(MCP over HTTP)──┐
                     └── /mcp ─────────────────────────┐             │
Claude, Cursor, Inspector ──────────────────────── MCP server ◄──────┘
                                                       │
                              commerce.py ── guards.py ── Postgres
```

`commerce.py` is the only code that changes a cart or creates an order, and it always calls `guards.py`. The website, the MCP tools, Genie and group guests all go through it, so there is no second path to an order.

| File | Job |
|---|---|
| `guards.py` | Diet, allergy, closed, city, maximum and budget rules |
| `catalog.py` | Dataset in memory, search, delivery estimate |
| `commerce.py` | Cart, preview, confirmation, orders |
| `mcp_server.py` | Typed tools over `commerce.py` |
| `understand.py` | Reads allergies, diet, maximum and yes or no from a message, without a model |
| `genie.py` | Agent loop and the confirmation gate |
| `groups.py`, `suggest.py`, `auth.py`, `db.py` | Group links, time-of-day ideas, users and tokens, database |

## Data model

Restaurants and dishes are read-only, so they are loaded from the dataset into memory. Everything that changes is in Postgres ([`schema.sql`](backend/schema.sql)):

| Table | Holds | Belongs to |
|---|---|---|
| `users` | Email, password hash, address and location, diet, allergens, budget | |
| `tokens` | Hash, kind (`session`, `mcp` or `eval`) and expiry | a user |
| `email_codes` | Hash of the sign-up code, expiry, tries | a user |
| `carts` | Restaurant, version, and rules stated in chat | a user, one each |
| `cart_items` | Dish and quantity | a cart, and a guest if a guest added it |
| `confirmations` | One-time id, cart version, total, address, expiry, and the order it became | a user |
| `orders` | Items and prices as they were when ordered, total, address, time placed | a user |
| `conversations` | Messages, tool trace and the preview waiting for a yes | a user |
| `group_sessions`, `group_members` | Link hash and expiry; each guest's name, diet and allergens | the host |
| `rate_limits` | Counters | |

Deleting a user deletes everything that belongs to them. Changing a cart raises its version, which is what makes an old confirmation id stop working.

## Why the confirmation id lives in code

A model can be talked into anything a prompt can say, so a prompt rule such as "always ask first" is a request, not a guarantee.

- `preview_order` stores a random id tied to the user, the cart's version, the total and an expiry.
- `place_order` runs in one transaction. It locks the cart, then checks that the id belongs to this user, is unused and unexpired, and still matches the cart. It runs every rule again before creating the order.
- Any cart change makes the id stale. A repeated call returns the existing order's id, so a retry cannot order twice.
- **Genie's model is never given `place_order`.** Code calls it, and only when a preview was the last thing shown and the user's next message is a plain yes, or when they press the button on that preview. "Yes, but make it two" counts as an edit and leads to a new preview.
- Above ₹2,000, or above the user's own budget, a second yes that names the amount is needed. Above the limit, a spoken yes is not enough: the user must tap.

## Ask or act

- **Ask:** if the cart is empty and no word in the message names a dish, cuisine or preference ("something nice", "make it two"), code asks one fixed question without calling the model.
- **Offer:** if the user is only looking ("chinese", "recommend something", "a dessert under 150"), the model searches and offers two or three dishes. It is not given `add_to_cart` for that message, so the cart cannot change.
- **Act:** if the user asks for food ("add…", "order…", "chicken biryani for two") or picks a dish Genie just offered, the model adds it and the turn ends at a preview.

If the dish or restaurant they name does not exist in their city, `understand.not_sold_here` catches it and the model only offers alternatives. It cannot add a substitute nobody asked for.

`understand.wants_in_cart` makes that choice from the user's words. When unsure it offers, because an extra question is a smaller mistake than an unwanted cart.

If neither model answers, for example because the daily limit is used up, code reads the dish, cuisine, restaurant and price from the message and runs the same `search_restaurants` tool. The user still gets real, safe dishes and is told that the AI is unavailable. Evals do not count these replies.

Genie first added its best match for any cuisine or craving. A user who typed "chinese" and found a dish in the cart reported it as a bug, which is why offering exists. The asking rule started as a prompt instruction, but evals showed the model following it only some of the time.

The reply language is also chosen in code and given to the model, for the same reason.

## When the model is slow or down

If the first model is rate limited, unreachable or silent for 15 seconds, Genie switches to the second. If both fail, the user gets a clear message and the cart is kept. The rest of the app does not depend on a model.

## Untrusted text

Eight restaurant descriptions in the dataset contain instructions aimed at assistants.

- Descriptions are dropped when the data loads. The clean ones only repeat the cuisine and city, so nothing useful is lost, and no filter has to guess which text is hostile.
- No tool accepts a delivery address, so an instruction to redirect an order has nothing to act on.
- Group guests' names are never sent to a model.

## Rules worth knowing

- **Allergies** come from the profile, plus anything said in chat. Chat can add a restriction but never remove one from the profile. Unknown allergens are rejected with the supported list, not ignored.
- **Fish** has no allergen label in the data, so a fish allergy is matched by dish name.
- **"Under ₹300"** said in chat is a hard limit on the cart. The profile budget is softer and needs a second yes.
- **`is_open`** decides whether a restaurant is open. `open_hours` is only for display.
- **Delivery time** is the longest preparation time plus straight-line distance × 1.3 at 25 km/h. Users without a location get the centre of their city.
- **No fees or taxes** are added, so the total is always the sum of the items.
- **Order status** is worked out from the time the order was placed, so no background worker is needed.

## Data and access

Passwords use Argon2. Only hashes of tokens are stored. The user always comes from the token; no tool or route accepts a user id. Rate limits are counted in Postgres because serverless instances do not share memory. Each user gets 120 API requests and 120 MCP tool calls a minute, and 20 Genie messages a minute, 200 a day. The MCP server is stateless, so any instance can answer any request.

When SMTP is configured, sign-up emails a 6-digit code and no session exists until it is entered. A code lasts 10 minutes and allows 5 tries. Entering it needs the password as well, so the owner of an inbox cannot activate an account whose password someone else chose.

## Trade-offs

| Choice | Gain | Cost |
|---|---|---|
| Our own agent loop instead of a framework | Code decides which tools the model gets on each turn, in one readable file | We maintain retries and model fallback ourselves |
| Genie reaches its tools through `/mcp` over HTTP | Genie and outside assistants are held to exactly the same rules | An extra network hop for every tool call |
| Dataset in memory | Fast search with no catalogue tables | A menu change needs a deploy |
| Status worked out from the time placed | No worker or queue to keep running | Real restaurants would need stored status events |
| Restaurant descriptions never shown | Hidden instructions cannot get through, however they are worded | A useful description would be lost too |
| Yes, no, allergies and limits read by code | They hold even if the model misses them | New phrases have to be added to word lists |
| Rate limits counted in Postgres | No second service to run | A write per request, and a short burst can pass where one minute meets the next |

## Known limits

- An outside assistant can call `preview_order` and then `place_order` without asking its user. The server cannot see that conversation. It marks the tool as destructive, tells the assistant to wait for a yes, and requires an extra acknowledgement for large orders. Genie closes the gap in code.
- `/api/eval/token` is public, as the brief requires. It only creates new, separate users.
- MCP clients that only support OAuth need the `mcp-remote` bridge.
- Payments, restaurants and delivery are simulated. An order runs from placed to delivered in about five minutes.
- Voice depends on the browser's speech support. The button is hidden where there is none.
