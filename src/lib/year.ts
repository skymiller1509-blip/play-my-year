// Play My Year — the generated-year contract.
// The AI Gateway function returns exactly this shape; zod validates it
// (and retries once). The Phaser engine and the React UI both read it.
// Never change this shape without updating the generate-year prompt too.

import { z } from "zod";

export const TERRAINS = [
  "city",
  "forest",
  "ice",
  "desert",
  "space",
  "ocean",
  "office",
  "night",
] as const;
export type Terrain = (typeof TERRAINS)[number];

export const ENEMY_TYPES = ["walker", "flyer", "jumper"] as const;
export const POWERUP_EFFECTS = ["speed", "jump", "shield", "double"] as const;
export const BOSS_ATTACKS = ["charge", "rain", "split"] as const;

const hexColour = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "must be a #rrggbb hex colour");

const enemySchema = z.object({
  name: z.string().min(1).max(40),
  type: z.enum(ENEMY_TYPES),
});

const levelSchema = z.object({
  month: z.string().min(1).max(20),
  name: z.string().min(1).max(60),
  story: z.string().min(1).max(80),
  difficulty: z.number().int().min(1).max(5),
  terrain: z.enum(TERRAINS),
  enemies: z.array(enemySchema).min(1).max(3),
  powerup: z.object({
    name: z.string().min(1).max(40),
    effect: z.enum(POWERUP_EFFECTS),
  }),
  collectible: z.string().min(1).max(30),
});

export const yearSchema = z.object({
  title: z.string().min(1).max(80),
  theme: z.object({
    palette: z.array(hexColour).length(3),
  }),
  levels: z.array(levelSchema).length(12),
  boss: z.object({
    name: z.string().min(1).max(40),
    taunt: z.string().min(1).max(120),
    attackPattern: z.enum(BOSS_ATTACKS),
    hp: z.number().int().min(3).max(6),
    defeatLine: z.string().min(1).max(120),
  }),
  ending: z.object({
    headline: z.string().min(1).max(80),
    message: z.string().min(1).max(300),
    word: z.string().min(1).max(20),
  }),
});

export type GeneratedYear = z.infer<typeof yearSchema>;
export type Level = GeneratedYear["levels"][number];

/** The 8 questionnaire answers, in order. Kept in React state only. */
export interface YearAnswers {
  name: string;
  wins: string;
  hardMoments: string;
  almostBroke: string;
  bestMonth: string;
  worstMonth: string;
  learned: string;
  keptGoing: string;
  oneWord: string;
}

export const QUESTION_STEPS: { key: keyof YearAnswers; question: string; placeholder: string; hint: string }[] = [
  { key: "name", question: "WHAT IS YOUR NAME, PLAYER?", placeholder: "Your name or nickname", hint: "This goes on your game cartridge." },
  { key: "wins", question: "YOUR 3 BIGGEST WINS THIS YEAR?", placeholder: "e.g. shipped my first app, passed my exams, ran 5k", hint: "Wins become power-ups. Separate them with commas." },
  { key: "hardMoments", question: "YOUR 2 HARDEST MOMENTS?", placeholder: "e.g. the failed launch, the long winter", hint: "Hard moments become enemies. Keep it playful." },
  { key: "almostBroke", question: "THE MOMENT THAT ALMOST BROKE YOU?", placeholder: "e.g. the deadline from hell", hint: "This becomes the final boss. One moment only." },
  { key: "bestMonth", question: "BEST MONTH AND WORST MONTH?", placeholder: "e.g. best: April, worst: November", hint: "Best month is the easiest level. Worst month is the hardest." },
  { key: "learned", question: "SOMETHING NEW YOU LEARNED?", placeholder: "e.g. I can build games now", hint: "New skills become collectibles." },
  { key: "keptGoing", question: "WHO OR WHAT KEPT YOU GOING?", placeholder: "e.g. my sister, my dog, spite", hint: "This becomes your strongest power-up." },
  { key: "oneWord", question: "YOUR YEAR IN ONE WORD?", placeholder: "e.g. comeback", hint: "One word. It ends your game in huge letters." },
];

/** Tiny deterministic PRNG so the same year always plays the same way. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable numeric seed from a game slug. */
export function seedFromSlug(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function level(
  monthIdx: number,
  name: string,
  story: string,
  difficulty: number,
  terrain: Terrain,
  enemies: { name: string; type: "walker" | "flyer" | "jumper" }[],
  powerup: { name: string; effect: "speed" | "jump" | "shield" | "double" },
  collectible: string,
): Level {
  return {
    month: MONTHS[monthIdx],
    name,
    story,
    difficulty,
    terrain,
    enemies,
    powerup,
    collectible,
  };
}

/**
 * "Try a demo year" — a prebuilt year so judges can play in one click
 * without typing. Fictional player Alex; warm, funny, universal.
 */
export const DEMO_YEAR: GeneratedYear = {
  title: "Alex's 2026: The Comeback Year",
  theme: { palette: ["#ff3ea5", "#2de2e6", "#ffd319"] },
  levels: [
    level(0, "Frozen Start", "New year, same bugs. Alex boots up anyway.", 2, "ice",
      [{ name: "The Blank Page", type: "walker" }], { name: "First Coffee", effect: "speed" }, "Snowflake"),
    level(1, "Valentine's Bug Hunt", "Love is in the air. So are the errors.", 2, "city",
      [{ name: "The Typo", type: "jumper" }], { name: "Best Friend Text", effect: "shield" }, "Heart"),
    level(2, "The Big Pitch", "Alex pitches the dream. The room goes quiet.", 3, "office",
      [{ name: "Impostor Syndrome", type: "flyer" }, { name: "The Deadline", type: "walker" }],
      { name: "Deep Breath", effect: "jump" }, "Sticky Note"),
    level(3, "April Showers", "Best month! Everything clicks at last.", 1, "forest",
      [{ name: "The Doubt", type: "walker" }], { name: "Shipped It!", effect: "double" }, "Flower"),
    level(4, "Desert of Deadlines", "Three launches. One Alex. No water.", 4, "desert",
      [{ name: "The Deadline", type: "walker" }, { name: "Scope Creep", type: "jumper" }],
      { name: "Mum's Cooking", effect: "shield" }, "Cactus Flower"),
    level(5, "Halfway Hero", "Six months in. The save file holds.", 2, "space",
      [{ name: "The Burnout", type: "flyer" }], { name: "Weekend Off", effect: "speed" }, "Star"),
    level(6, "The Long Summer", "Sun, code, and one very patient dog.", 2, "ocean",
      [{ name: "The Distraction", type: "jumper" }], { name: "Dog Walk", effect: "jump" }, "Shell"),
    level(7, "Back to School", "New skills, new tools, same Alex.", 3, "city",
      [{ name: "The Tutorial", type: "walker" }, { name: "Impostor Syndrome", type: "flyer" }],
      { name: "Study Group", effect: "double" }, "Pencil"),
    level(8, "The Crunch", "The launch that almost broke everything.", 4, "night",
      [{ name: "The Deadline", type: "walker" }, { name: "The Burnout", type: "flyer" }],
      { name: "Best Friend Text", effect: "shield" }, "Lantern"),
    level(9, "Golden October", "The demo works. The crowd cheers.", 2, "forest",
      [{ name: "The Doubt", type: "walker" }], { name: "Shipped It!", effect: "speed" }, "Leaf"),
    level(10, "November Rain", "Worst month. Grey skies, grey code.", 5, "ice",
      [{ name: "The Burnout", type: "flyer" }, { name: "Impostor Syndrome", type: "jumper" }, { name: "The Deadline", type: "walker" }],
      { name: "Mum's Cooking", effect: "shield" }, "Umbrella"),
    level(11, "The Final Push", "One last level. Everything you learned, at once.", 4, "space",
      [{ name: "The Doubt", type: "walker" }, { name: "Scope Creep", type: "jumper" }],
      { name: "Deep Breath", effect: "double" }, "Firework"),
  ],
  boss: {
    name: "THE LAUNCH THAT ALMOST BROKE ME",
    taunt: "You cannot ship this. Give up now!",
    attackPattern: "rain",
    hp: 4,
    defeatLine: "Shipped anyway. The crowd goes wild!",
  },
  ending: {
    headline: "YOU DID IT, ALEX!",
    message: "Twelve months, twelve levels, one comeback. You kept going when it got hard, and that is the whole game.",
    word: "comeback",
  },
};

// The demo year must pass the same validation as AI output.
yearSchema.parse(DEMO_YEAR);
