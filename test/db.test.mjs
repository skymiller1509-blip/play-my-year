// Play My Year — DB function tests against a REAL local Postgres.
// Requires: local postgres on 5432 with database playmyyear, user pmy.
// (Created by the build setup; see README. On Netlify the same code runs
// against the provisioned Netlify Database via NETLIFY_DB_URL.)
// Run: NETLIFY_DB_URL=postgresql://pmy:pmy-local@localhost:5432/playmyyear npm test
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { bundle } from "./helpers.mjs";

process.env.NETLIFY_DB_URL =
  process.env.NETLIFY_DB_URL ?? "postgresql://pmy:pmy-local@localhost:5432/playmyyear";

const { DEMO_YEAR } = await bundle("src/lib/year.ts");
const saveGame = await bundle("netlify/functions/save-game.mts");
const getGame = await bundle("netlify/functions/get-game.mts");
const submitRun = await bundle("netlify/functions/submit-run.mts");
const leaderboard = await bundle("netlify/functions/leaderboard.mts");
const wall = await bundle("netlify/functions/wall.mts");
const seedWall = await bundle("netlify/functions/seed-wall.mts");

function req(path, method, body) {
  return new Request(`http://localhost${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function call(fn, request) {
  const res = await fn.default(request, {});
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

before(() => {
  // Fresh schema for every run.
  execSync(
    `PGPASSWORD=pmy-local psql -h localhost -U pmy -d playmyyear -v ON_ERROR_STOP=1 -c "DROP TABLE IF EXISTS runs; DROP TABLE IF EXISTS games;" -f netlify/database/migrations/0001-init.sql`,
    { cwd: new URL("..", import.meta.url).pathname, stdio: "pipe" },
  );
});

let slug;

test("save-game stores the demo year and returns a slug", async () => {
  const { status, data } = await call(saveGame, req("/api/save-game", "POST", {
    owner_name: "Alex",
    year: DEMO_YEAR,
  }));
  assert.equal(status, 201, JSON.stringify(data));
  assert.match(data.slug, /^alex-2026-[a-z0-9]{4}$/);
  assert.equal(data.url, `/play/${data.slug}`);
  slug = data.slug;
});

test("save-game rejects an invalid year", async () => {
  const bad = JSON.parse(JSON.stringify(DEMO_YEAR));
  bad.levels = bad.levels.slice(0, 5);
  const { status } = await call(saveGame, req("/api/save-game", "POST", {
    owner_name: "Alex",
    year: bad,
  }));
  assert.equal(status, 400);
});

test("get-game loads the year and counts plays", async () => {
  const first = await call(getGame, req(`/api/get-game?slug=${slug}`, "GET"));
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(first.data.game.title, DEMO_YEAR.title);
  assert.equal(first.data.game.plays, 1);
  const second = await call(getGame, req(`/api/get-game?slug=${slug}`, "GET"));
  assert.equal(second.data.game.plays, 2);
});

test("get-game 404s on an unknown slug", async () => {
  const { status } = await call(getGame, req("/api/get-game?slug=nope-2026-xxxx", "GET"));
  assert.equal(status, 404);
});

test("submit-run records a run and returns rank 1, then rank 2", async () => {
  const r1 = await call(submitRun, req("/api/submit-run", "POST", {
    game_id: slug, player_name: "Alex", time_ms: 300_000, score: 1200,
  }));
  assert.equal(r1.status, 201, JSON.stringify(r1.data));
  assert.equal(r1.data.rank, 1);
  const r2 = await call(submitRun, req("/api/submit-run", "POST", {
    game_id: slug, player_name: "Sam", time_ms: 420_000, score: 900,
  }));
  assert.equal(r2.status, 201);
  assert.equal(r2.data.rank, 2);
});

test("submit-run rejects an impossibly fast run", async () => {
  const { status, data } = await call(submitRun, req("/api/submit-run", "POST", {
    game_id: slug, player_name: "Cheat", time_ms: 60_000, score: 99999,
  }));
  assert.equal(status, 400, JSON.stringify(data));
});

test("submit-run 404s on an unknown game", async () => {
  const { status } = await call(submitRun, req("/api/submit-run", "POST", {
    game_id: "nope-2026-xxxx", player_name: "Alex", time_ms: 300_000, score: 100,
  }));
  assert.equal(status, 404);
});

test("leaderboard returns fastest first", async () => {
  const { status, data } = await call(leaderboard, req(`/api/leaderboard?game_id=${slug}`, "GET"));
  assert.equal(status, 200);
  assert.equal(data.runs.length, 2);
  assert.equal(data.runs[0].player_name, "Alex");
  assert.equal(data.runs[0].time_ms, 300_000);
  assert.equal(data.runs[1].player_name, "Sam");
});

test("wall lists the saved game", async () => {
  const { status, data } = await call(wall, req("/api/wall", "GET"));
  assert.equal(status, 200);
  assert.equal(data.newest.length, 1);
  assert.equal(data.newest[0].id, slug);
  assert.equal(data.mostPlayed.length, 1);
});

test("seed-wall inserts 6 sample years, then 0 on repeat", async () => {
  const first = await call(seedWall, req("/api/seed-wall", "POST"));
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(first.data.inserted, 6);
  assert.equal(first.data.total, 7); // 1 saved + 6 samples
  const second = await call(seedWall, req("/api/seed-wall", "POST"));
  assert.equal(second.data.inserted, 0);
  assert.equal(second.data.total, 7);
});

test("wall now shows 7 games, most-played first is the demo game", async () => {
  const { data } = await call(wall, req("/api/wall", "GET"));
  assert.equal(data.newest.length, 7);
  assert.equal(data.mostPlayed[0].id, slug); // 2 plays beats 0-play samples
});
