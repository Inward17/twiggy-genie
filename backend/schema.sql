-- Idempotent: applied on every cold start under an advisory lock.
CREATE TABLE IF NOT EXISTS users (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         TEXT UNIQUE,                       -- NULL for eval users
  password_hash TEXT,
  city          TEXT NOT NULL,
  address       TEXT NOT NULL,
  lat           DOUBLE PRECISION NOT NULL,
  lng           DOUBLE PRECISION NOT NULL,
  diet          TEXT NOT NULL CHECK (diet IN ('veg','jain','eggetarian','nonveg')),
  allergens     TEXT[] NOT NULL DEFAULT '{}',
  budget        INTEGER CHECK (budget > 0),
  is_eval       BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- False only between sign-up and typing the emailed code. No token is issued until then.
ALTER TABLE users ADD COLUMN IF NOT EXISTS verified BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS email_codes (
  user_id    BIGINT PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  hash       TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  tries      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tokens (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  hash       TEXT NOT NULL UNIQUE,                 -- sha256; the raw token is never stored
  user_id    BIGINT NOT NULL REFERENCES users ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('session','mcp','eval')),
  label      TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tokens_user ON tokens (user_id);

-- One cart per user, created with the user, so the row can always be locked.
CREATE TABLE IF NOT EXISTS carts (
  user_id       BIGINT PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  restaurant_id TEXT,
  version       INTEGER NOT NULL DEFAULT 0,        -- bumped on every change; confirmations are tied to it
  diets         TEXT[] NOT NULL DEFAULT '{}',      -- extra rules stated in chat, on top of the profile
  allergens     TEXT[] NOT NULL DEFAULT '{}',
  max_total     INTEGER,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS group_sessions (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  host_id    BIGINT NOT NULL REFERENCES users ON DELETE CASCADE,
  link_hash  TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS group_sessions_host ON group_sessions (host_id);

CREATE TABLE IF NOT EXISTS group_members (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id   BIGINT NOT NULL REFERENCES group_sessions ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  diet       TEXT NOT NULL,
  allergens  TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS cart_items (
  id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id   BIGINT NOT NULL REFERENCES carts ON DELETE CASCADE,
  dish_id   TEXT NOT NULL,
  quantity  INTEGER NOT NULL CHECK (quantity > 0),
  member_id BIGINT REFERENCES group_members ON DELETE CASCADE,  -- NULL: added by the cart owner
  UNIQUE NULLS NOT DISTINCT (user_id, dish_id, member_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id            TEXT PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL,
  items         JSONB NOT NULL,                    -- name and price snapshot
  total         INTEGER NOT NULL,
  address       TEXT NOT NULL,
  eta_minutes   INTEGER NOT NULL,
  placed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS orders_user ON orders (user_id, placed_at DESC);

CREATE TABLE IF NOT EXISTS confirmations (
  id           TEXT PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users ON DELETE CASCADE,
  cart_version INTEGER NOT NULL,
  total        INTEGER NOT NULL,
  address      TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  order_id     TEXT REFERENCES orders              -- set once, when the order is placed
);

CREATE TABLE IF NOT EXISTS conversations (
  id         TEXT PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users ON DELETE CASCADE,
  history    JSONB NOT NULL DEFAULT '[]',          -- user and assistant text plus tool trace
  pending    JSONB,                                -- preview waiting for the user's yes
  asked      BOOLEAN NOT NULL DEFAULT false,       -- last assistant turn was a question
  busy_until TIMESTAMPTZ,                          -- one active turn at a time
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_user ON conversations (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  key    TEXT NOT NULL,
  bucket BIGINT NOT NULL,
  count  INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (key, bucket)
);
