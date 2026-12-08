// Play My Year — leaderboard: top 10 fastest completed runs for a game.
// GET /api/leaderboard?game_id=alex-2026-x7k2 -> { runs: [...] }

import type { Config, Context } from "@netlify/functions";
import { getDb, json, err } from "./_lib/util.mts";

export const config: Config = { path: "/api/leaderboard", method: "GET" };

export default async (req: Request, _context: Context): Promise<Response> => {
  const gameId = new URL(req.url).searchParams.get("game_id") ?? "";
  if (!gameId) return err("Pass ?game_id=.", 400);
  let db;
  try {
    db = getDb();
  } catch (e) {
    return err(e instanceof Error ? e.message : "Database unavailable.", 503);
  }
  try {
    const runs = await db.sql<{ player_name: string; time_ms: number; score: number; created_at: string }>`
      SELECT player_name, time_ms, score, created_at FROM runs
      WHERE game_id = ${gameId} AND completed = TRUE
      ORDER BY time_ms ASC, created_at ASC
      LIMIT 10
    `;
    return json({ runs });
  } catch (e) {
    return err(`Could not load the leaderboard: ${e instanceof Error ? e.message : String(e)}`, 500);
  }
};
