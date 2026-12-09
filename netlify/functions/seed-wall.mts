// Play My Year — seed-wall: seed the Wall of Years with 6 sample years.
// POST /api/seed-wall -> { inserted, total }
// Idempotent: ON CONFLICT (id) DO NOTHING, so calling it twice is safe.
// Run once after the first deploy so the Wall never looks empty.

import type { Config, Context } from "@netlify/functions";
import { SAMPLE_YEARS } from "../../src/lib/sampleYears.ts";
import { getDb, json, err } from "./_lib/util.mts";

export const config: Config = { path: "/api/seed-wall", method: "POST" };

export default async (_req: Request, _context: Context): Promise<Response> => {
  let db;
  try {
    db = getDb();
  } catch (e) {
    return err(e instanceof Error ? e.message : "Database unavailable.", 503);
  }
  try {
    // Make sure the tables exist even if the deploy-time migration did not run.
    await db.sql`
      CREATE TABLE IF NOT EXISTS games (
        id TEXT PRIMARY KEY,
        owner_name TEXT NOT NULL,
        title TEXT NOT NULL,
        year_json JSONB NOT NULL,
        plays INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
    await db.sql`
      CREATE TABLE IF NOT EXISTS runs (
        id BIGSERIAL PRIMARY KEY,
        game_id TEXT NOT NULL REFERENCES games (id) ON DELETE CASCADE,
        player_name TEXT NOT NULL,
        time_ms INTEGER NOT NULL CHECK (time_ms > 0),
        score INTEGER NOT NULL DEFAULT 0,
        completed BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
    let inserted = 0;
    for (const s of SAMPLE_YEARS) {
      const rows = await db.sql<{ inserted: number }>`
        INSERT INTO games (id, owner_name, title, year_json)
        VALUES (${s.slug}, ${s.owner_name}, ${s.title}, ${JSON.stringify(s.year)}::jsonb)
        ON CONFLICT (id) DO NOTHING
        RETURNING 1 AS inserted
      `;
      inserted += rows.length;
    }
    const total = await db.sql<{ n: string }>`SELECT COUNT(*) AS n FROM games`;
    return json({ inserted, total: Number(total[0]?.n ?? 0) });
  } catch (e) {
    const detail =
      e instanceof Error
        ? `${e.message} | cause: ${(e as Error & { cause?: { message?: string } }).cause?.message ?? (e as Error & { cause?: unknown }).cause ?? "n/a"} | code: ${(e as Error & { code?: unknown }).code ?? "n/a"}`
        : String(e);
    return err(`Could not seed the wall: ${detail}`, 500);
  }
};
