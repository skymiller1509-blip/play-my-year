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
    return err(`Could not seed the wall: ${e instanceof Error ? e.message : String(e)}`, 500);
  }
};
