from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Cookie, Depends, FastAPI, Header, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr, Field

from . import auth, commerce, db, guards, mcp_server
from .auth import User
from .guards import Refusal

mcp_app = mcp_server.app()  # must exist before session_manager is used


@asynccontextmanager
async def lifespan(_: FastAPI):
    await db.connect()
    try:
        async with mcp_server.mcp.session_manager.run():  # a mounted app's own lifespan never runs
            yield
    finally:
        await db.disconnect()


app = FastAPI(title="Twiggy Commerce API", lifespan=lifespan)
# No credentials: other sites can use bearer tokens (browser MCP clients) but never the session cookie.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"], expose_headers=["Mcp-Session-Id"])

STATUS = {"BAD_LOGIN": 401, "UNAUTHENTICATED": 401, "RATE_LIMITED": 429, "EMAIL_TAKEN": 409, "ORDER_NOT_FOUND": 404,
          "DISH_NOT_FOUND": 404, "RESTAURANT_NOT_FOUND": 404, "GROUP_NOT_FOUND": 404,
          "UNKNOWN_ALLERGEN": 422, "UNKNOWN_DIET": 422, "UNKNOWN_CITY": 422}


@app.exception_handler(Refusal)
async def _refusal(_: Request, exc: Refusal):
    return JSONResponse({"error": exc.code, "message": exc.message}, STATUS.get(exc.code, 409))


def client_ip(request: Request) -> str:
    return (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "?")).split(",")[0].strip()


async def current_user(authorization: Annotated[str | None, Header()] = None, twiggy_session: Annotated[str | None, Cookie()] = None) -> User:
    token = authorization[7:] if authorization and authorization.lower().startswith("bearer ") else twiggy_session
    user = await auth.user_for_token(token, ("session", "eval")) if token else None
    if not user:
        raise Refusal("UNAUTHENTICATED", "Please log in.")
    return user


CurrentUser = Annotated[User, Depends(current_user)]


# --- accounts -----------------------------------------------------------------------------------

class Profile(BaseModel):
    city: str = Field("Bengaluru", max_length=40)
    diet: str = Field("nonveg", max_length=20)
    allergens: list[str] = Field(default_factory=list, max_length=20)
    budget: int | None = Field(None, gt=0, le=1_000_000)
    address: str | None = Field(None, max_length=200)
    lat: float | None = Field(None, ge=-90, le=90)
    lng: float | None = Field(None, ge=-180, le=180)

    def clean(self) -> dict:
        return auth.clean_profile(**self.model_dump(include=set(Profile.model_fields)))


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)


class Signup(Credentials, Profile):
    pass


class Me(BaseModel):
    email: str | None
    city: str
    address: str
    diet: str
    allergens: list[str]
    budget: int | None


def _me(u: User) -> Me:
    return Me(email=u.email, city=u.city, address=u.address, diet=u.diet, allergens=list(u.allergens), budget=u.budget)


async def _start_session(request: Request, response: Response, user_id: int) -> Me:
    token = await auth.issue_token(user_id, "session")
    https = request.headers.get("x-forwarded-proto", request.url.scheme) == "https"
    response.set_cookie("twiggy_session", token, max_age=auth.TTL_DAYS["session"] * 86400, httponly=True, samesite="lax", secure=https)
    return _me(await auth.load_user(user_id))


@app.post("/api/auth/signup", status_code=201)
async def signup(body: Signup, request: Request, response: Response) -> Me:
    await db.rate_limit(f"signup:{client_ip(request)}", 20, 3600)
    return await _start_session(request, response, await auth.create_user(body.clean(), body.email, body.password))


@app.post("/api/auth/login")
async def login(body: Credentials, request: Request, response: Response) -> Me:
    await db.rate_limit(f"login:{client_ip(request)}", 30, 900)
    await db.rate_limit(f"login:{body.email.lower()}", 10, 900)
    return await _start_session(request, response, await auth.check_login(body.email, body.password))


@app.post("/api/auth/logout", status_code=204)
async def logout(response: Response, twiggy_session: Annotated[str | None, Cookie()] = None) -> None:
    if twiggy_session:
        await db.pool().execute("DELETE FROM tokens WHERE hash = $1", auth.sha(twiggy_session))
    response.delete_cookie("twiggy_session")


@app.get("/api/me")
async def me(user: CurrentUser) -> Me:
    return _me(user)


@app.put("/api/me")
async def update_me(body: Profile, user: CurrentUser) -> Me:
    profile = body.clean()
    if body.lat is None and profile["city"] == user.city:  # keep the saved location when only the text changed
        profile["lat"], profile["lng"] = user.lat, user.lng
    await auth.update_profile(user.id, profile)
    return _me(await auth.load_user(user.id))


class TokenOut(BaseModel):
    token: str


class TokenInfo(BaseModel):
    id: int
    label: str


@app.get("/api/tokens")
async def list_tokens(user: CurrentUser) -> list[TokenInfo]:
    rows = await db.pool().fetch("SELECT id, label FROM tokens WHERE user_id = $1 AND kind = 'mcp' AND label <> 'genie' "
                                 "AND expires_at > now() ORDER BY id DESC", user.id)
    return [TokenInfo(**r) for r in rows]


class TokenIn(BaseModel):
    label: str = Field("My assistant", min_length=1, max_length=40)


@app.post("/api/tokens", status_code=201)
async def create_token(body: TokenIn, user: CurrentUser) -> TokenOut:
    await db.rate_limit(f"token:{user.id}", 20, 3600)
    return TokenOut(token=await auth.issue_token(user.id, "mcp", body.label if body.label != "genie" else "my genie"))


@app.delete("/api/tokens/{token_id}", status_code=204)
async def revoke_token(token_id: int, user: CurrentUser) -> None:
    await db.pool().execute("DELETE FROM tokens WHERE id = $1 AND user_id = $2 AND kind = 'mcp'", token_id, user.id)


@app.post("/api/eval/token")
async def eval_token(body: Profile, request: Request) -> TokenOut:
    """Public by design (required by the brief): makes a fresh, isolated test user."""
    await db.rate_limit(f"eval:{client_ip(request)}", 300, 3600)
    return TokenOut(token=await auth.issue_token(await auth.create_user(body.clean(), is_eval=True), "eval"))


# --- commerce -----------------------------------------------------------------------------------

@app.get("/api/restaurants")
async def restaurants(user: CurrentUser, query: str = "", cuisine: str | None = None, veg_only: bool = False,
                      max_price: int | None = None, min_rating: float | None = None, max_eta_minutes: int | None = None,
                      min_spice: int | None = None, max_spice: int | None = None, include_closed: bool = False,
                      sort_by: str = "rating", limit: int = 10) -> mcp_server.SearchOut:
    return await mcp_server.run_search(user, query=query[:100], cuisine=cuisine, veg_only=veg_only, max_price=max_price,
                                       min_rating=min_rating, max_eta_minutes=max_eta_minutes, min_spice=min_spice,
                                       max_spice=max_spice, include_closed=include_closed, sort_by=sort_by, limit=limit)


@app.get("/api/restaurants/{restaurant_id}/menu")
async def menu(restaurant_id: str, user: CurrentUser) -> mcp_server.MenuOut:
    return await mcp_server.run_menu(user, restaurant_id)


class ItemIn(BaseModel):
    dish_id: str = Field(max_length=10)
    quantity: int = Field(1, ge=0, le=guards.MAX_QUANTITY)
    replace_cart: bool = False


@app.get("/api/cart")
async def cart(user: CurrentUser) -> commerce.Cart:
    return await commerce.view_cart(user.id)


@app.post("/api/cart/items")
async def cart_add(body: ItemIn, user: CurrentUser) -> commerce.Cart:
    return await commerce.add_to_cart(user.id, body.dish_id, body.quantity, body.replace_cart)


@app.put("/api/cart/items")
async def cart_set(body: ItemIn, user: CurrentUser) -> commerce.Cart:
    return await commerce.update_cart_item(user.id, body.dish_id, body.quantity, any_member=body.quantity == 0)


@app.delete("/api/cart", status_code=204)
async def cart_clear(user: CurrentUser) -> None:
    await commerce.clear_cart(user.id)


@app.post("/api/orders/preview")
async def order_preview(user: CurrentUser) -> commerce.Preview:
    return await commerce.preview_order(user.id)


class PlaceIn(BaseModel):
    confirmation_id: str = Field(max_length=100)
    acknowledge_over_limit: bool = False


@app.post("/api/orders", status_code=201)
async def order_place(body: PlaceIn, user: CurrentUser) -> commerce.Order:
    return await commerce.place_order(user.id, body.confirmation_id, body.acknowledge_over_limit)


@app.get("/api/orders")
async def orders(user: CurrentUser) -> list[commerce.Order]:
    return await commerce.past_orders(user.id, limit=20)


@app.get("/api/orders/{order_id}")
async def order_get(order_id: str, user: CurrentUser) -> commerce.Order:
    return await commerce.track_order(user.id, order_id)


@app.post("/api/orders/{order_id}/cancel")
async def order_cancel(order_id: str, user: CurrentUser) -> commerce.Order:
    return await commerce.cancel_order(user.id, order_id)


@app.get("/api/health")
async def health() -> dict:
    return {"ok": await db.pool().fetchval("SELECT 1") == 1}


# The SDK would advertise an OAuth server we do not run, which can push clients into a sign-in that cannot work.
@app.get("/.well-known/{path:path}", include_in_schema=False)
async def no_oauth(path: str) -> Response:
    return Response(status_code=404)


app.mount("/", mcp_app)  # last: this matches every remaining path, and serves /mcp
