// Play My Year — save-game: store a generated year, return its share link.
// POST /api/save-game { owner_name, year } -> { slug, url }

import type { Config, Context } from "@netlify/functions";
import { yearSchema } from "../../src/lib/year.ts";
import { getDb, json, err, makeSlug } from "./_lib/util.mts";

export const config: Config = { path: "/api/save-game", method: "POST" };

export default async (req: Request, _context: Context): Promise<Response> => {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return err("Send { owner_name, year } as JSON.", 400);
  }
  const b = body as { owner_name?: unknown; year?: unknown };
  if (typeof b.owner_name !== "string" || !b.owner_name.trim() || b.owner_name.length > 40) {
    return err("owner_name must be 1-40 characters.", 400);
  }
  const year = yearSchema.safeParse(b.year);
  if (!year.success) {
    return err(`Invalid year: ${year.error.issues.map((i) => i.message).join("; ")}`, 400);
  }
  let db;
  try {
    db = getDb();
  } catch (e) {
    return err(e instanceof Error ? e.message : "Database unavailable.", 503);
  }
  const slug = makeSlug(b.owner_name);
  try {
    await db.sql`
      INSERT INTO games (id, owner_name, title, year_json)
      VALUES (${slug}, ${b.owner_name.trim()}, ${year.data.title}, ${JSON.stringify(year.data)}::jsonb)
    `;
  } catch (e) {
    return err(`Could not save the game: ${e instanceof Error ? e.message : String(e)}`, 500);
  }
  return json({ slug, url: `/play/${slug}` }, 201);
};
