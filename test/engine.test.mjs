// Play My Year engine tests — layout builder only (no browser needed).
// Bundles src/game/engine.ts with esbuild, aliasing `phaser` and `tone`
// to tiny stubs (the layout builder never touches them at runtime),
// then checks determinism, jumpability, on-platform pickups, the goal,
// and the level-12 boss layout across all 12 DEMO_YEAR levels.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = "/tmp/pmy-engine-test";
fs.mkdirSync(tmp, { recursive: true });

// --- minimal Phaser stub: only what engine.ts touches at import time ---
fs.writeFileSync(
  path.join(tmp, "phaser-stub.mjs"),
  `export class Scene { constructor(key) { this.sys = { settings: { key } }; } }
export class Game {
  constructor(config) { this.config = config; this.scene = { getScene: () => null }; }
  destroy() {}
}
const Scale = { FIT: 1, CENTER_BOTH: 2, RESIZE: 3 };
const KeyCodes = { A: 65, D: 68, W: 87, P: 80, ESC: 27, UP: 38, SPACE: 32 };
const Input = { Keyboard: { KeyCodes, JustDown: () => false } };
export default { AUTO: 0, CANVAS: 1, WEBGL: 2, Game, Scene, Scale, Input };
`,
);

// --- minimal Tone stub: sfx.ts only constructs synths at startAudio() time ---
fs.writeFileSync(
  path.join(tmp, "tone-stub.mjs"),
  `export const start = async () => {};
export const now = () => 0;
export const getTransport = () => ({ bpm: { value: 120 }, start() {}, stop() {} });
class DummySynth { constructor() {} toDestination() { return this; } triggerAttackRelease() {} }
export class Synth extends DummySynth {}
export class PolySynth extends DummySynth {}
export class NoiseSynth extends DummySynth {}
export class Loop { constructor() {} start() { return this; } stop() {} dispose() {} }
export default { start, now, getTransport, Synth, PolySynth, NoiseSynth, Loop };
`,
);

const esbuild = path.join(root, "node_modules", ".bin", "esbuild");
const engineBundle = path.join(tmp, "engine.bundle.mjs");
const yearBundle = path.join(tmp, "year.bundle.mjs");

execFileSync(
  esbuild,
  [
    path.join(root, "src", "game", "engine.ts"),
    "--bundle",
    "--format=esm",
    "--platform=node",
    `--alias:phaser=${path.join(tmp, "phaser-stub.mjs")}`,
    `--alias:tone=${path.join(tmp, "tone-stub.mjs")}`,
    `--outfile=${engineBundle}`,
    "--log-level=error",
  ],
  { stdio: "inherit" },
);
execFileSync(
  esbuild,
  [
    path.join(root, "src", "lib", "year.ts"),
    "--bundle",
    "--format=esm",
    "--platform=node",
    `--outfile=${yearBundle}`,
    "--log-level=error",
  ],
  { stdio: "inherit" },
);

const { buildLevelLayout } = await import(engineBundle);
const { DEMO_YEAR, seedFromSlug } = await import(yearBundle);

const SEED = seedFromSlug("demo-alex-2026");

function onPlatform(layout, x, y) {
  // Item sits just above a platform surface, horizontally inside it.
  return layout.platforms.some(
    (p) => x >= p.x && x <= p.x + p.w && y >= p.y - 40 && y <= p.y,
  );
}

test("determinism: same inputs give identical layout JSON", () => {
  for (let i = 0; i < 12; i++) {
    const a = buildLevelLayout(DEMO_YEAR, i, SEED);
    const b = buildLevelLayout(DEMO_YEAR, i, SEED);
    assert.equal(JSON.stringify(a), JSON.stringify(b), `level ${i + 1} differs`);
  }
  const other = buildLevelLayout(DEMO_YEAR, 0, SEED + 1);
  assert.notEqual(
    JSON.stringify(other),
    JSON.stringify(buildLevelLayout(DEMO_YEAR, 0, SEED)),
    "different seed should change the layout",
  );
});

test("all 12 levels: jumpable gaps, pickups on platforms, goal reachable", () => {
  for (let i = 0; i < 12; i++) {
    const layout = buildLevelLayout(DEMO_YEAR, i, SEED);
    const tag = `level ${i + 1} (${DEMO_YEAR.levels[i].name})`;

    // world shape
    assert.ok(layout.platforms.length >= 5, `${tag}: too few platforms`);
    assert.equal(layout.platforms[0].x, 0, `${tag}: first platform must start at x=0`);
    const last = layout.platforms[layout.platforms.length - 1];
    assert.ok(last.x + last.w >= 2350, `${tag}: chain must reach the right edge`);

    // consecutive platforms: jumpable gaps
    const sorted = [...layout.platforms].sort((a, b) => a.x - b.x);
    for (let j = 1; j < sorted.length; j++) {
      const prev = sorted[j - 1];
      const cur = sorted[j];
      const gap = cur.x - (prev.x + prev.w);
      const rise = prev.y - cur.y; // positive = cur is higher
      assert.ok(gap >= 0 && gap <= 170, `${tag}: gap ${gap}px between platforms ${j - 1}->${j}`);
      assert.ok(rise <= 110, `${tag}: rise ${rise}px between platforms ${j - 1}->${j}`);
    }

    // spawn on the first platform
    assert.ok(onPlatform(layout, layout.spawn.x, layout.spawn.y + 10) ||
      (layout.spawn.x >= layout.platforms[0].x &&
        layout.spawn.x <= layout.platforms[0].x + layout.platforms[0].w),
      `${tag}: spawn not on first platform`);

    // enemies on platforms
    assert.equal(
      layout.enemies.length,
      DEMO_YEAR.levels[i].enemies.length,
      `${tag}: enemy count`,
    );
    for (const e of layout.enemies) {
      assert.ok(onPlatform(layout, e.x, e.y + 10), `${tag}: enemy ${e.name} not on a platform`);
    }

    // power-up and collectible on platforms
    assert.ok(onPlatform(layout, layout.powerup.x, layout.powerup.y), `${tag}: power-up not on a platform`);
    assert.ok(onPlatform(layout, layout.collectible.x, layout.collectible.y), `${tag}: collectible not on a platform`);
    assert.equal(layout.powerup.name, DEMO_YEAR.levels[i].powerup.name, `${tag}: power-up name`);
    assert.equal(layout.collectible.name, DEMO_YEAR.levels[i].collectible, `${tag}: collectible name`);

    // goal on the final platform
    assert.ok(
      layout.goalX >= last.x && layout.goalX <= last.x + last.w,
      `${tag}: goalX ${layout.goalX} not on final platform`,
    );
  }
});

test("level 12 boss layout exists", () => {
  const layout = buildLevelLayout(DEMO_YEAR, 11, SEED);
  assert.ok(layout.boss, "level 12 layout has no boss");
  assert.equal(layout.boss.name, DEMO_YEAR.boss.name);
  assert.equal(layout.boss.hp, DEMO_YEAR.boss.hp);
  assert.ok(layout.boss.hp >= 3 && layout.boss.hp <= 6, "boss hp out of 3-6 range");
  const last = layout.platforms[layout.platforms.length - 1];
  assert.ok(
    layout.boss.x >= last.x && layout.boss.x <= last.x + last.w,
    "boss not on final platform",
  );
  // levels 1-11 have no boss
  for (let i = 0; i < 11; i++) {
    assert.equal(buildLevelLayout(DEMO_YEAR, i, SEED).boss, undefined, `level ${i + 1} should have no boss`);
  }
});
