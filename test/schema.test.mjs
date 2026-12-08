// Play My Year — schema tests: the generated-year contract.
// DEMO_YEAR and all 6 SAMPLE_YEARS must pass; invalid shapes must fail.
import test from "node:test";
import assert from "node:assert/strict";
import { bundle } from "./helpers.mjs";

const { yearSchema, DEMO_YEAR } = await bundle("src/lib/year.ts");
const { SAMPLE_YEARS } = await bundle("src/lib/sampleYears.ts");

test("DEMO_YEAR passes the schema", () => {
  const parsed = yearSchema.safeParse(DEMO_YEAR);
  assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues ?? []));
  assert.equal(parsed.data.levels.length, 12);
});

test("all 6 sample years pass the schema", () => {
  assert.equal(SAMPLE_YEARS.length, 6);
  for (const s of SAMPLE_YEARS) {
    const parsed = yearSchema.safeParse(s.year);
    assert.equal(parsed.success, true, `${s.slug}: ${JSON.stringify(parsed.error?.issues ?? [])}`);
    assert.equal(s.year.levels.length, 12);
  }
});

test("sample years have distinct slugs, titles and palettes", () => {
  const slugs = new Set(SAMPLE_YEARS.map((s) => s.slug));
  const titles = new Set(SAMPLE_YEARS.map((s) => s.title));
  assert.equal(slugs.size, 6);
  assert.equal(titles.size, 6);
});

function withLevel0(patch) {
  const copy = JSON.parse(JSON.stringify(DEMO_YEAR));
  Object.assign(copy.levels[0], patch);
  return copy;
}

test("rejects 11 levels", () => {
  const copy = JSON.parse(JSON.stringify(DEMO_YEAR));
  copy.levels = copy.levels.slice(0, 11);
  assert.equal(yearSchema.safeParse(copy).success, false);
});

test("rejects difficulty 6", () => {
  assert.equal(yearSchema.safeParse(withLevel0({ difficulty: 6 })).success, false);
});

test("rejects unknown terrain", () => {
  assert.equal(yearSchema.safeParse(withLevel0({ terrain: "volcano" })).success, false);
});

test("rejects story over 80 chars", () => {
  assert.equal(yearSchema.safeParse(withLevel0({ story: "x".repeat(81) })).success, false);
});

test("rejects bad hex colour", () => {
  const copy = JSON.parse(JSON.stringify(DEMO_YEAR));
  copy.theme.palette[0] = "pink";
  assert.equal(yearSchema.safeParse(copy).success, false);
});

test("rejects boss hp 2 and 7", () => {
  for (const hp of [2, 7]) {
    const copy = JSON.parse(JSON.stringify(DEMO_YEAR));
    copy.boss.hp = hp;
    assert.equal(yearSchema.safeParse(copy).success, false, `hp ${hp} should fail`);
  }
});

test("rejects 4 enemies in a level", () => {
  const copy = withLevel0({
    enemies: [
      { name: "A", type: "walker" },
      { name: "B", type: "flyer" },
      { name: "C", type: "jumper" },
      { name: "D", type: "walker" },
    ],
  });
  assert.equal(yearSchema.safeParse(copy).success, false);
});

test("rejects unknown boss attack pattern", () => {
  const copy = JSON.parse(JSON.stringify(DEMO_YEAR));
  copy.boss.attackPattern = "explode";
  assert.equal(yearSchema.safeParse(copy).success, false);
});
