// Play My Year — wall: the Wall of Years.
// GET /api/wall -> { mostPlayed: [...], newest: [...] } (30 each)
// Each entry: id, owner_name, title, plays, best_time_ms, palette.

import type { Config, Context } from "@netlify/functions";
import { getDb, json, err } from "./_lib/util.mts";

export const config: Config = { path: "/api/wall", method: "GET" };

interface WallRow {
  id: string;
  owner_name: string;
  title: string;
  plays: number;
  best_time_ms: number | null;
  palette: string[];
}

export default async (_req: Request, _context: Context): Promise<Response> => {
  let db;
  try {
    db = getDb();
  } catch (e) {
    return err(e instanceof Error ? e.message : "Database unavailable.", 503);
  }
  try {
    const mostPlayed = await db.sql<WallRow>`
      SELECT g.id, g.owner_name, g.title, g.plays,
        (SELECT MIN(time_ms) FROM runs r WHERE r.game_id = g.id AND r.completed = TRUE) AS best_time_ms,
        (g.year_json->'theme'->>'palette')::jsonb AS palette
      FROM games g ORDER BY g.plays DESC, g.created_at DESC LIMIT 30
    `;
    const newest = await db.sql<WallRow>`
      SELECT g.id, g.owner_name, g.title, g.plays,
        (SELECT MIN(time_ms) FROM runs r WHERE r.game_id = g.id AND r.completed = TRUE) AS best_time_ms,
        (g.year_json->'theme'->>'palette')::jsonb AS palette
      FROM games g ORDER BY g.created_at DESC LIMIT 30
    `;
    return json({ mostPlayed, newest });
  } catch (e) {
    return err(`Could not load the wall: ${e instanceof Error ? e.message : String(e)}`, 500);
  }
};
