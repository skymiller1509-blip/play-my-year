// Play My Year — share-card: 1200x630 OG image per game.
// GET /api/share-card?slug=alex-2026-x7k2 -> PNG (title, palette, boss name, best time).
// Rendered with satori (React -> SVG) + @resvg/resvg-js (SVG -> PNG).
// Fonts are Press Start 2P + VT323, fetched from the Google Fonts repo at
// runtime and cached in memory (warm invocations reuse them). If the fonts
// cannot be fetched, the function returns 502 instead of a broken image.

import type { Config, Context } from "@netlify/functions";
import React from "react";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { getDb, err } from "./_lib/util.mts";

export const config: Config = { path: "/api/share-card", method: "GET" };

const FONT_URLS = {
  press: "https://github.com/google/fonts/raw/main/ofl/pressstart2p/PressStart2P-Regular.ttf",
  vt: "https://github.com/google/fonts/raw/main/ofl/vt323/VT323-Regular.ttf",
};

let fontCache: { press: ArrayBuffer; vt: ArrayBuffer } | null = null;

async function loadFonts() {
  if (fontCache) return fontCache;
  const [press, vt] = await Promise.all([
    fetch(FONT_URLS.press).then((r) => {
      if (!r.ok) throw new Error("Press Start 2P font fetch failed");
      return r.arrayBuffer();
    }),
    fetch(FONT_URLS.vt).then((r) => {
      if (!r.ok) throw new Error("VT323 font fetch failed");
      return r.arrayBuffer();
    }),
  ]);
  fontCache = { press, vt };
  return fontCache;
}

function fmtTime(ms: number | null): string {
  if (ms == null) return "NO RUNS YET";
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default async (req: Request, _context: Context): Promise<Response> => {
  const slug = new URL(req.url).searchParams.get("slug") ?? "";
  if (!slug) return err("Pass ?slug=.", 400);
  let db;
  try {
    db = getDb();
  } catch (e) {
    return err(e instanceof Error ? e.message : "Database unavailable.", 503);
  }
  let game: { title: string; owner_name: string; year_json: { theme?: { palette?: string[] }; boss?: { name?: string } } };
  try {
    const rows = await db.sql<{ title: string; owner_name: string; year_json: unknown }>`
      SELECT title, owner_name, year_json FROM games WHERE id = ${slug}
    `;
    if (rows.length === 0) return err("No game with that link.", 404);
    game = rows[0] as typeof game;
    const best = await db.sql<{ t: number | null }>`
      SELECT MIN(time_ms) AS t FROM runs WHERE game_id = ${slug} AND completed = TRUE
    `;
    var bestTime = best[0]?.t ?? null;
  } catch (e) {
    return err(`Could not load the game: ${e instanceof Error ? e.message : String(e)}`, 500);
  }
  const palette = game.year_json.theme?.palette ?? ["#ff3ea5", "#2de2e6", "#ffd319"];
  const bossName = game.year_json.boss?.name ?? "THE FINAL BOSS";
  let fonts;
  try {
    fonts = await loadFonts();
  } catch (e) {
    return err(`Could not load fonts for the card: ${e instanceof Error ? e.message : String(e)}`, 502);
  }
  const el = React.createElement(
    "div",
    {
      style: {
        width: 1200, height: 630, display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center", backgroundColor: "#0b0820",
        color: "#ffffff", fontFamily: "VT323", position: "relative",
      },
    },
    React.createElement("div", {
      style: { position: "absolute", top: 0, left: 0, right: 0, height: 12, backgroundColor: palette[0] },
    }),
    React.createElement("div", {
      style: { position: "absolute", bottom: 0, left: 0, right: 0, height: 12, backgroundColor: palette[1] },
    }),
    React.createElement("div", {
      style: { fontFamily: "Press Start 2P", fontSize: 28, color: palette[0], marginBottom: 24 },
    }, "PLAY MY YEAR"),
    React.createElement("div", {
      style: { fontFamily: "Press Start 2P", fontSize: 44, color: "#ffffff", textAlign: "center", lineHeight: 1.4, paddingLeft: 60, paddingRight: 60 },
    }, game.title.toUpperCase()),
    React.createElement("div", {
      style: { fontSize: 36, color: palette[1], marginTop: 28 },
    }, `FINAL BOSS: ${bossName}`),
    React.createElement("div", {
      style: { fontSize: 40, color: palette[2], marginTop: 12 },
    }, `BEST TIME: ${fmtTime(bestTime)}  ·  ${game.owner_name.toUpperCase()}'s 2026`),
    React.createElement("div", {
      style: { fontSize: 28, color: "#8a86a8", marginTop: 24 },
    }, "Your 2026. Now playable."),
  );
  try {
    const svg = await satori(el, {
      width: 1200,
      height: 630,
      fonts: [
        { name: "Press Start 2P", data: fonts.press, weight: 400, style: "normal" },
        { name: "VT323", data: fonts.vt, weight: 400, style: "normal" },
      ],
    });
    const png = new Resvg(svg, { fitTo: { mode: "width", value: 1200 } }).render().asPng();
    return new Response(png as unknown as BodyInit, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch (e) {
    return err(`Could not render the card: ${e instanceof Error ? e.message : String(e)}`, 500);
  }
};
