// Play My Year — submit-run: record a finished run.
// POST /api/submit-run { game_id, player_name, time_ms, score }
// -> { rank } (the player's place on that game's leaderboard).
// Anti-cheat: a full year is 12 levels of 30-45s each, so any run under
// 2 minutes is impossible and rejected. Rate-limited by IP: 10/min.

import type { Config, Context } from "@netlify/functions";
import { getDb, json, err, rateLimited, clientIp } from "./_lib/util.mts";

export const config: Config = { path: "/api/submit-run", method: "POST" };

export const MIN_RUN_MS = 120_000; // 2 minutes: 12 levels cannot be beaten faster
export const MAX_RUN_MS = 3_600_000; // 1 hour: longer than that is not a real run

export default async (req: Request, _context: Context): Promise<Response> => {
  if (rateLimited(`submit-run:${clientIp(req)}`, 10, 60_000)) {
    return err("Too many runs. Slow down.", 429);
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return err("Send { game_id, player_name, time_ms, score } as JSON.", 400);
  }
  const b = body as { game_id?: unknown; player_name?: unknown; time_ms?: unknown; score?: unknown };
  if (typeof b.game_id !== "string" || !b.game_id) return err("game_id is required.", 400);
  if (typeof b.player_name !== "string" || !b.player_name.trim() || b.player_name.length > 30) {
    return err("player_name must be 1-30 characters.", 400);
  }
  if (typeof b.time_ms !== "number" || !Number.isFinite(b.time_ms) || b.time_ms < MIN_RUN_MS || b.time_ms > MAX_RUN_MS) {
    return err(`time_ms must be a real run between ${MIN_RUN_MS}ms and ${MAX_RUN_MS}ms.`, 400);
  }
  if (typeof b.score !== "number" || !Number.isFinite(b.score) || b.score < 0 || b.score > 1_000_000) {
    return err("score must be 0-1000000.", 400);
  }
  let db;
  try {
    db = getDb();
  } catch (e) {
    return err(e instanceof Error ? e.message : "Database unavailable.", 503);
  }
  try {
    const exists = await db.sql<{ id: string }>`SELECT id FROM games WHERE id = ${b.game_id}`;
    if (exists.length === 0) return err("No game with that id.", 404);
    await db.sql`
      INSERT INTO runs (game_id, player_name, time_ms, score, completed)
      VALUES (${b.game_id}, ${b.player_name.trim()}, ${Math.round(b.time_ms)}, ${Math.round(b.score)}, TRUE)
    `;
    const rankRows = await db.sql<{ rank: string }>`
      SELECT COUNT(*) + 1 AS rank FROM runs
      WHERE game_id = ${b.game_id} AND completed = TRUE AND time_ms < ${Math.round(b.time_ms)}
    `;
    return json({ rank: Number(rankRows[0]?.rank ?? 1) }, 201);
  } catch (e) {
    return err(`Could not save the run: ${e instanceof Error ? e.message : String(e)}`, 500);
  }
};
