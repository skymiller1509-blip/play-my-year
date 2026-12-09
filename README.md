# Play My Year 🕹️

**Your 2026. Now playable.**

Answer 8 quick questions, and AI builds a retro pixel platformer from your year: 12 months become 12 short levels, your wins become power-ups, your struggles become enemies, and your hardest moment is the final boss. Beat it, and you get your year's ending screen. Every game gets its own link, so friends can play *your* year and race for the best time.

Built for **Netlify Unwrapped Week 2** (Year in review), with **Netlify AI Gateway** and **Netlify Database**.

**Live app:** [LIVE URL — set after deploy]
**Demo video:** [VIDEO LINK]

## How it works

1. **Questions** — 8 quick answers: your name, 3 wins, 2 hard moments, the moment that almost broke you, best/worst month, something new you learned, who kept you going, your year in one word.
2. **AI Gateway designs the year** — a Netlify Function sends the answers to `gpt-4o-mini` through the Netlify AI Gateway (OpenAI SDK with no constructor args; Netlify injects the key and base URL). The model returns strict JSON, validated with zod, retried once if parsing fails. The schema is in `src/lib/year.ts`: title, 3-colour theme palette, exactly 12 levels (month, name, story, difficulty 1–5, terrain, 1–3 enemies, power-up, collectible), boss (name, taunt, attack pattern, HP 3–6, defeat line), ending (headline, message, word).
3. **Phaser 3 plays the year** — a side-scrolling platformer, procedurally built from the JSON with a seeded random generator, so the same year always plays the same way. Run, jump, double-jump. Stomp enemies, grab power-ups and collectibles. Level 12 is the boss fight. 3 lives, a timer, a score.
4. **Database stores it all** — Netlify Database (managed Postgres, `@netlify/database`) with tables `games` and `runs` (migration in `netlify/database/migrations/0001-init.sql`). Functions: `save-game`, `get-game`, `submit-run` (rejects runs under 2 minutes, rate-limited by IP), `leaderboard` (top 10 fastest), `wall` (30 most-played + 30 newest), `seed-wall` (seeds 6 sample years, idempotent), `share-card` (1200×630 OG image per game, rendered with satori + resvg).
5. **Share it** — every game lives at `/play/:slug`. The Wall of Years (`/wall`) shows every game as a cartridge. "Try a demo year" plays a prebuilt year with no typing.

## The look

1980s arcade cabinet: Press Start 2P titles, VT323 story text, Silkscreen buttons, near-black `#0b0820` with neon pink `#ff3ea5`, electric cyan `#2de2e6`, arcade yellow `#ffd319`, lime `#7cff4f`. CRT scanlines + vignette, scrolling starfield, blinking INSERT COIN, chunky buttons that squash when pressed, typewriter text, pixel-square confetti. All sound is synthesized in code with Tone.js (`src/lib/sfx.ts`) — no audio files. Speaker toggle remembered in localStorage; reduced-motion turns off the flicker.

## Run it locally

```bash
npm install
npm run dev
```

The app works locally without Netlify: the demo year and sample years are bundled, and the questionnaire falls back to playing in-memory if the API is unavailable.

To test the functions + database locally, you need Postgres and the env var:

```bash
# local Postgres (Ubuntu): sudo apt-get install -y postgresql
# create database playmyyear, user pmy
NETLIFY_DB_URL=postgresql://pmy:pmy-local@localhost:5432/playmyyear npm test
```

`npm test` runs 29 checks (schema, generate-year retry with a mocked LLM, all DB functions against real Postgres, and engine layouts). The live AI Gateway call is NOT tested locally — the gateway only activates on Netlify after a production deploy with AI enabled. Real-browser tested 8 Dec 2026: full 12-level flow, boss fight, ending screen (see SUBMISSION.md).

## Deploy (Eddie's steps)

1. Repo already created by Eddie 8 Dec 2026: https://github.com/skymiller1509-blip/play-my-year (public). Code already pushed 8 Dec 2026 — nothing to push.
2. Import it into Netlify (publish directory `dist`, build command `npm run build`, Node 24).
3. After the **first production deploy**, enable AI on the site in the Netlify dashboard (AI Gateway activates only after a production deploy) and confirm the Database is provisioned (it is automatic once `@netlify/database` is installed and migrations exist).
4. `POST /api/seed-wall` once to seed the Wall with 6 sample years.
5. Submit at https://www.netlify.com/unwrapped/submit/ — theme **Year in review**, primitives **Netlify AI Gateway** + **Netlify Database**. No production deploys after submission until the 18 December finale.

## Honest limits

- The live AI Gateway call is untested locally (no gateway credentials here); only the schema validation + retry logic is tested, with a mocked LLM. It is verified against Netlify's live providers endpoint that `gpt-4o-mini` exists on the gateway.
- The live Database is untested until the first deploy; locally everything is verified against real Postgres 16 with the same migration.
- Dynamic OG meta tags are set by JavaScript, so link-preview crawlers (X/WhatsApp) will not see per-game cards; the share-card function exists for when the link is opened.
- No accounts: anyone can play any year from its link, and anyone can submit a run time with any nickname. The 2-minute minimum and IP rate limit blunt casual cheating; a determined cheater can still fake a time.
- The demo year and sample years are fictional; the "Try a demo year" button is labelled as a demo.

## Team

Wrappies · @EmeraldPop15035

## License

MIT
