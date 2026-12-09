# Play My Year — Netlify Unwrapped Week 2 submission pack (draft, 8 Dec 2026)

Prepared for Eddie. Week 2 closes **Tue 15 Dec 2026, 08:59 WAT**. No production deploys after submission until the 18 Dec finale.

- Theme: **Year in review**
- Primitives: **Netlify AI Gateway** + **Netlify Database**
- Live site: [LIVE URL — set after deploy]
- Repo: https://github.com/skymiller1509-blip/play-my-year (created by Eddie 8 Dec 2026, public; code pushed 8 Dec 2026 — 40 files, 41 commits, latest 12aa1c70, verified live 9 Dec 2026)
- Demo video: [VIDEO LINK — 60-90s, record after deploy]

## Submit-form values (copy-paste)

- Name: Princess Ada-ihuoma
- Email: ihuomaprincess906@gmail.com
- App name: Play My Year
- One-liner: "Your 2026, as a game you can actually play: AI turns your year into 12 platformer levels with your wins as power-ups and your hardest moment as the final boss."
- Theme: Year in review
- Primitives: Netlify AI Gateway, Netlify Database
- Live site URL: [LIVE URL]
- Code repo URL: https://github.com/skymiller1509-blip/play-my-year
- Team: sky
- How it uses the primitives: "AI Gateway designs every level: a Netlify Function sends the player's 8 answers to gpt-4o-mini through the Gateway, which returns strict JSON for all 12 levels, the boss and the ending, validated with zod. Netlify Database (Postgres) stores every game, every run and every leaderboard, and powers the Wall of Years."
- Screenshot / Loom: demo video link (or a screenshot of the landing page).

## What is built

- Landing with START, INSERT COIN, "Try a demo year", recently-played strip.
- 8-question questionnaire, one per screen, typewriter text.
- `generate-year` function (AI Gateway, gpt-4o-mini, zod + one retry).
- Phaser 3 platformer: 12 seeded levels, 30-45s each, 3 lives, timer, score, boss fight on level 12, ending screen.
- Database: games + runs tables; save-game, get-game, submit-run (2-minute minimum, IP rate limit), leaderboard (top 10), wall (30 most-played + 30 newest), seed-wall (6 sample years), share-card (1200x630 OG PNG).
- Arcade look (Prompt 1.5): Press Start 2P / VT323 / Silkscreen, CRT overlay, starfield, chunky buttons, Tone.js synthesized sfx, mute toggle.
- Wall of Years with cartridges, tabs, best times with crowns.

## Verification (local, 8 Dec 2026)

- `npx tsc --noEmit`: clean, 0 errors.
- `npm run build`: passes (1013 modules, dist built in ~13s).
- `npm test`: **29/29 pass** (schema 11, generate-year retry 4 with mocked LLM, DB functions 11 against real local Postgres 16, engine layouts 3).
- Real-browser smoke test (headless Chromium, `scripts/smoke.py`): landing, demo year, Phaser canvas mounted and playing, Wall (sample fallback), questionnaire step 1 — all render, no page errors. Screenshots viewed.
- Real-browser full flow (`scripts/flow-probe.py`): all 12 levels complete in order, boss spawns on level 12 with HP 4, stomps register (HP drops), player damage / game-over / retry-level all work, boss defeat leads to nickname screen and the ending screen (verified by screenshot). **One ship-blocking bug found and fixed during this test:** a Tone.js scheduler throw in the boss-defeat fanfare killed the whole Phaser loop (see Honest limits).
- Share-card: renders a real 1200x630 PNG (verified by viewing it).
- Live AI Gateway call: NOT tested locally (gateway activates only after a production deploy with AI enabled). Live Database: NOT tested until first deploy.

## Eddie's steps (only she can do these)

1. Repo already created: https://github.com/skymiller1509-blip/play-my-year (public). Code already pushed 8 Dec 2026 — nothing to push.
2. Import it into Netlify (publish `dist`, build `npm run build`, Node 24).
3. After the first production deploy: enable AI on the site in the Netlify dashboard, confirm the Database is provisioned.
4. `POST /api/seed-wall` once.
5. Record the 60-90s demo (answer questions, AI builds the year, play a level, fight the boss, ending screen, open a friend's link, leaderboard), watch it, then upload Public.
6. Fill the submit form with the values above.

## Honest limits (state in the form if asked)

- **Fixed 8 Dec 2026 — boss-defeat freeze (was ship-blocking):** beating the boss threw a Tone.js scheduler error ("Start time must be strictly greater than previous start time") inside the victory fanfare. The throw aborted the ending callback AND killed Phaser's whole game loop (Phaser registers the next animation frame only after the game step returns), freezing the game on the victory banner forever. Fixed two ways: every Tone.js call is now wrapped so audio can never throw into game code (`src/lib/sfx.ts`), and the ending callback is scheduled first in `bossDefeated` (`src/game/engine.ts`). Re-tested end to end in a real browser after the fix: boss defeat leads to the nickname screen and the ending screen, no page errors.
- AI Gateway live call untested until first deploy; Database live untested until first deploy.
- Real-browser playtesting was done at ~6 fps (headless software rendering on this VM), so hand-played jumping/stomping feel and boss-dodge timing are unproven at full speed; the level layouts are proven jumpable by test and the mechanics (move, jump, stomp, damage, game-over, retry) were all observed working live.
- Dynamic OG meta tags are set by JavaScript, so crawlers will not see per-game cards.
- Anyone can play any year from its link and submit a run with any nickname; the 2-minute minimum + IP rate limit blunt casual cheating only.
