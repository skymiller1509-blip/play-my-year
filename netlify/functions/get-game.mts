// Play My Year — get-game: load a year by slug and count the play.
// GET /api/get-game?slug=alex-2026-x7k2 -> { game: { id, owner_name, title, year, plays } }

import type { Config, Context } from "@netlify/functions";
import { yearSchema } from "../../src/lib/year.ts";
import { getDb, json, err } from "./_lib/util.mts";

export const config: Config = { path: "/api/get-game", method: "GET" };

export default async (req: Request, _context: Context): Promise<Response> => {
  const slug = new URL(req.url).searchParams.get("slug") ?? "";
  if (!slug) return err("Pass ?slug=.", 400);
  let db;
  try {
    db = getDb();
  } catch (e) {
    return err(e instanceof Error ? e.message : "Database unavailable.", 503);
  }
  try {
    const rows = await db.sql<{ id: string; owner_name: string; title: string; year_json: unknown; plays: number }>`
      UPDATE games SET plays = plays + 1 WHERE id = ${slug}
      RETURNING id, owner_name, title, year_json, plays
    `;
    const row = rows[0];
    if (!row) return err("No game with that link.", 404);
    const year = yearSchema.safeParse(row.year_json);
    if (!year.success) return err("That saved year is corrupted.", 500);
    return json({
      game: {
        id: row.id,
        owner_name: row.owner_name,
        title: row.title,
        year: year.data,
        plays: row.plays,
      },
    });
  } catch (e) {
    return err(`Could not load the game: ${e instanceof Error ? e.message : String(e)}`, 500);
  }
};
