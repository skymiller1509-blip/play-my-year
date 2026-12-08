-- Play My Year — 0001-init
-- Netlify Database applies migrations in netlify/database/migrations/
-- automatically on deploy. Tables: games (one per generated year) and
-- runs (one per completed play-through).

CREATE TABLE IF NOT EXISTS games (
  id          TEXT PRIMARY KEY,          -- short slug, e.g. "alex-2026-x7k2"
  owner_name  TEXT NOT NULL,
  title       TEXT NOT NULL,
  year_json   JSONB NOT NULL,            -- the validated GeneratedYear
  plays       INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS runs (
  id          BIGSERIAL PRIMARY KEY,
  game_id     TEXT NOT NULL REFERENCES games (id) ON DELETE CASCADE,
  player_name TEXT NOT NULL,
  time_ms     INTEGER NOT NULL CHECK (time_ms > 0),
  score       INTEGER NOT NULL DEFAULT 0,
  completed   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS runs_game_time_idx ON runs (game_id, time_ms ASC);
CREATE INDEX IF NOT EXISTS games_plays_idx ON games (plays DESC);
CREATE INDEX IF NOT EXISTS games_created_idx ON games (created_at DESC);
