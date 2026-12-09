// Play My Year — generate-year tests: retry + validation with a MOCKED
// OpenAI client. The live LLM call is never made in tests (no gateway key
// here); these tests prove the parse/retry logic around it.
import test from "node:test";
import assert from "node:assert/strict";
import { bundle } from "./helpers.mjs";

const { generateYearWithClient } = await bundle("netlify/functions/generate-year.mts");
const { DEMO_YEAR } = await bundle("src/lib/year.ts");

const ANSWERS = {
  name: "Alex",
  wins: "Shipped my app, ran 5k, passed exams",
  hardMoments: "The failed launch, the long winter",
  almostBroke: "The deadline from hell",
  bestMonth: "best: April, worst: November",
  worstMonth: "November",
  learned: "I can build games",
  keptGoing: "My sister",
  oneWord: "comeback",
};

function mockClient(responses) {
  let i = 0;
  return {
    chat: {
      completions: {
        create: async () => {
          const content = responses[Math.min(i, responses.length - 1)];
          i += 1;
          return { choices: [{ message: { content } }] };
        },
      },
    },
  };
}

test("valid JSON on first try returns the year", async () => {
  const year = await generateYearWithClient(
    mockClient([JSON.stringify(DEMO_YEAR)]),
    ANSWERS,
  );
  assert.equal(year.title, DEMO_YEAR.title);
  assert.equal(year.levels.length, 12);
});

test("invalid JSON first, valid second: retries once and succeeds", async () => {
  const year = await generateYearWithClient(
    mockClient(["not json at all", JSON.stringify(DEMO_YEAR)]),
    ANSWERS,
  );
  assert.equal(year.title, DEMO_YEAR.title);
});

test("schema-invalid JSON first, valid second: retries and succeeds", async () => {
  const bad = JSON.parse(JSON.stringify(DEMO_YEAR));
  bad.levels = bad.levels.slice(0, 11); // 11 levels: invalid
  const year = await generateYearWithClient(
    mockClient([JSON.stringify(bad), JSON.stringify(DEMO_YEAR)]),
    ANSWERS,
  );
  assert.equal(year.levels.length, 12);
});

test("bad responses: throws after retries", async () => {
  await assert.rejects(
    generateYearWithClient(mockClient(["garbage", "also garbage"]), ANSWERS),
    /could not produce a valid year/i,
  );
});
