// Play My Year — generate-year function.
// Sends the 8 questionnaire answers to an LLM through the Netlify AI
// Gateway and returns strict JSON for the year, validated with zod.
// Retry once if parsing fails.
//
// VERIFIED against Netlify's own docs + live providers endpoint
// (api.netlify.com/api/v1/ai-gateway/providers/detailed, 8 Dec 2026):
// - Use the provider's official SDK with NO constructor args; Netlify
//   injects OPENAI_API_KEY / OPENAI_BASE_URL at runtime in Functions.
// - Model "gpt-4o-mini" is listed live (input $0.15 / output $0.60 per 1M
//   tokens — the cheapest reliable model on the gateway).
// - The gateway only activates after the site has had at least one
//   production deploy, and AI must be enabled on the site in the dashboard.
// - Gateway calls belong in Functions only, never in the browser.
// - Do NOT set your own OPENAI_API_KEY: that disables Netlify's injection
//   and bypasses the gateway.

import type { Config, Context } from "@netlify/functions";
import OpenAI from "openai";
import { z } from "zod";
import { yearSchema, type GeneratedYear, type YearAnswers } from "../../src/lib/year.ts";
import { json, err } from "./_lib/util.mts";

export const config: Config = { path: "/api/generate-year", method: "POST" };

const MODEL = "gpt-4o-mini";

const SYSTEM_PROMPT = `You are a warm, funny game narrator designing a retro pixel platformer from someone's year. You always reply with JSON only — no markdown, no commentary. Tone: funny, kind, a little epic. Never mock real pain. Keep everything global and universal: no real addresses, no slurs, no real people's full names beyond the player's own nickname. Enemy and power-up names are playful, never cruel.`;

function userPrompt(a: YearAnswers): string {
  return `Turn this person's 2026 into a 12-level platformer. Reply with JSON only, exactly this shape:
{"title": string, "theme": {"palette": [3 hex colours matching the year's mood]}, "levels": [exactly 12, one per month January..December], "boss": {...}, "ending": {...}}
Each level: {"month": "January", "name": short level name, "story": one funny line, max 80 chars, "difficulty": 1-5, "terrain": one of city|forest|ice|desert|space|ocean|office|night, "enemies": 1-3 of {"name": named after a struggle, "type": walker|flyer|jumper} (never 0, never []), "powerup": {"name": named after a win or what kept them going, "effect": speed|jump|shield|double}, "collectible": short name}
Boss: {"name": from the moment that almost broke them, "taunt": one line, "attackPattern": charge|rain|split, "hp": 3-6, "defeatLine": one warm line}
Ending: {"headline": short, "message": two warm sentences, "word": their one word}
Rules: the best month is the EASIEST level (difficulty 1) and the worst month is the HARDEST (difficulty 5). Difficulty rises and falls with the year, never all 5s. Every level MUST have 1 to 3 enemies. Never return an empty enemies array. If a month had no real struggle, name the enemy after a small annoyance from that month. Stories are funny, never cruel about real pain.

The answers:
- Name/nickname: ${a.name}
- 3 biggest wins: ${a.wins}
- 2 hardest moments: ${a.hardMoments}
- The moment that almost broke them: ${a.almostBroke}
- Best month and worst month: ${a.bestMonth}
- Something new they learned: ${a.learned}
- Who or what kept them going: ${a.keptGoing}
- Their year in one word: ${a.oneWord}`;
}

const answersSchema = z.object({
  name: z.string().min(1).max(40),
  wins: z.string().min(1).max(500),
  hardMoments: z.string().min(1).max(500),
  almostBroke: z.string().min(1).max(300),
  bestMonth: z.string().min(1).max(120),
  worstMonth: z.string().min(1).max(120),
  learned: z.string().min(1).max(300),
  keptGoing: z.string().min(1).max(300),
  oneWord: z.string().min(1).max(20),
});

type LlmClient = Pick<OpenAI, "chat">;

/** Pure generation logic — the OpenAI client is injectable so tests can mock it. */
export async function generateYearWithClient(
  client: LlmClient,
  answers: YearAnswers,
): Promise<GeneratedYear> {
  let lastError: unknown = null;
  let extraNote = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const completion = await client.chat.completions.create({
      model: MODEL,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt(answers) + extraNote },
      ],
      response_format: { type: "json_object" },
      temperature: 0.7,
      max_tokens: 4000,
    });
    const text = completion.choices[0]?.message?.content ?? "";
    try {
      const parsed: unknown = JSON.parse(text);
      return yearSchema.parse(parsed);
    } catch (e) {
      lastError = e;
      // Feed the exact validation failure back so the next try fixes it
      // instead of rolling the same mistake again (live failure 9 Dec 2026:
      // the model twice returned an empty enemies array on one level).
      const detail = e instanceof Error ? e.message : String(e);
      extraNote = `\n\nYour previous reply failed validation. Fix exactly this and return the full JSON again: ${detail.slice(0, 500)}`;
    }
  }
  throw new Error(
    `The level designer could not produce a valid year after 3 tries: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
  );
}

export default async (req: Request, _context: Context): Promise<Response> => {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return err("Send the 8 answers as JSON.", 400);
  }
  const parsed = answersSchema.safeParse(body);
  if (!parsed.success) {
    return err(`Invalid answers: ${parsed.error.issues.map((i) => i.message).join("; ")}`, 400);
  }
  if (!process.env.OPENAI_API_KEY) {
    // The gateway injects this at runtime on Netlify. Locally (or before the
    // first production deploy) it is absent — say so plainly, never fake it.
    return err(
      "AI Gateway is not available here yet. It activates after the site has a production deploy with AI enabled in the Netlify dashboard.",
      503,
    );
  }
  try {
    const year = await generateYearWithClient(new OpenAI(), parsed.data);
    return json({ year });
  } catch (e) {
    return err(e instanceof Error ? e.message : "Level design failed.", 502);
  }
};
