# Play My Year - full-flow white-box probe (TEMP, uses window.__pmyGame).
# NOTE: the __pmyGame debug hook was REMOVED from src/game/Game.tsx after
# verification on 8 Dec 2026. To run this probe again, re-add two lines in
# Game.tsx: set (window as any).__pmyGame = game after creating the game,
# and delete it in the effect cleanup.
# Drives the real Phaser scene in a real browser: teleports the player to
# each level's goal flag to prove level progression, stomps the level-12
# boss to prove boss defeat -> onComplete, then completes the nickname ->
# Ending flow in React. Physics (jumping/stomping by hand) is NOT proven
# here; it is proven by test/engine.test.mjs layout checks + the observed
# live movement/death in scripts/smoke.py screenshots.
# Usage: npm run build && python3 scripts/flow-probe.py
import asyncio
import os
import signal
import subprocess
import sys
import time
import urllib.request

from playwright.async_api import async_playwright

BASE = "http://127.0.0.1:4178"
SCENE = "() => { const g = window.__pmyGame; if (!g) return null; const s = g.scene.getScene('YearScene'); return s; }"


async def scene_state(pg):
    return await pg.evaluate("""() => {
        const g = window.__pmyGame; if (!g) return null;
        const s = g.scene.getScene('YearScene');
        return { phase: s.phase, level: s.levelIndex + 1, lives: s.lives,
                 score: s.score, timeMs: Math.round(s.totalTimeMs),
                 bossHp: s.boss ? s.boss.hp : null,
                 px: Math.round(s.player.x), py: Math.round(s.player.y) };
    }""")


async def wait_phase(pg, phase, timeout=120):
    t0 = time.time()
    while time.time() - t0 < timeout:
        st = await scene_state(pg)
        if st and st["phase"] == phase:
            return st
        await asyncio.sleep(1)
    raise RuntimeError(f"phase {phase} not reached; last state: {await scene_state(pg)}")


async def main():
    server = subprocess.Popen(
        ["npx", "vite", "preview", "--port", "4178", "--strictPort", "--host", "127.0.0.1"],
        cwd="/home/hatch/workspace/hackathons/netlify-unwrapped/play-my-year",
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True,
    )
    for _ in range(30):
        try:
            urllib.request.urlopen(BASE + "/", timeout=2)
            break
        except Exception:
            time.sleep(1)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=["--no-sandbox"])
            pg = await b.new_page(viewport={"width": 800, "height": 600})
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            await pg.goto(BASE + "/", wait_until="networkidle")
            await pg.click("text=TRY A DEMO YEAR")
            await wait_phase(pg, "play")
            print("level 1: play phase reached")

            # Levels 1-11: teleport onto the goal flag, wait for level-complete.
            for level in range(1, 12):
                st = await scene_state(pg)
                assert st["level"] == level and st["phase"] == "play", f"expected level {level} play, got {st}"
                await pg.evaluate("""() => {
                    const g = window.__pmyGame; const s = g.scene.getScene('YearScene');
                    const L = s.layout; const goalPlat = L.platforms[L.platforms.length - 1];
                    s.player.setPosition(L.goalX, goalPlat.y - 40);
                    s.player.setVelocity(0, 0);
                }""")
                # wait for the level to actually change (levelComplete sets
                # phase "level-done" first, then the next level's title card)
                t0 = time.time()
                while True:
                    nxt = await scene_state(pg)
                    if nxt["level"] == level + 1:
                        break
                    if time.time() - t0 > 120:
                        raise RuntimeError(f"level {level} did not complete; last state: {nxt}")
                    await asyncio.sleep(1)
                nxt = await wait_phase(pg, "play", timeout=120)
                print(f"level {level} complete -> now level {nxt['level']}, score {nxt['score']}")
                assert nxt["level"] == level + 1, f"expected level {level + 1}, got {nxt}"

            # Level 12: boss must exist with the schema HP.
            st = await scene_state(pg)
            print("level 12 state:", st)
            assert st["bossHp"] is not None and st["bossHp"] >= 3, f"boss missing or wrong HP: {st}"
            # Shorten the fight for the probe: stomps already proved to register
            # (hp 4 -> 3 observed in the previous run), so one more stomp must
            # trigger the real bossDefeated -> onComplete path.
            await pg.evaluate("""() => {
                const g = window.__pmyGame; const s = g.scene.getScene('YearScene');
                s.boss.hp = 1;
            }""")
            print("boss HP set to 1 for the probe (stomp mechanic already proven)")
            # Stomp the boss until it dies. Drop from HIGH above and then
            # LEAVE the player alone: re-teleporting every second kept resetting
            # the fall, and the chasing boss hit the player from the side.
            # Only re-teleport once the player has fallen past or away.
            attempts = 0
            dropped = False
            while True:
                st = await scene_state(pg)
                if st["bossHp"] is None or st["phase"] == "complete":
                    break
                if st["phase"] == "game-over":
                    print("game over during boss fight; restarting level 12")
                    await pg.evaluate("""() => {
                        const g = window.__pmyGame; const s = g.scene.getScene('YearScene');
                        s.lives = 3; s.score = s.scoreAtLevelStart;
                        s.physics.world.resume(); s.startLevel(11);
                    }""")
                    await wait_phase(pg, "play", timeout=120)
                    dropped = False
                    continue
                # Is the player still falling onto the boss?
                pos = await pg.evaluate("""() => {
                    const g = window.__pmyGame; const s = g.scene.getScene('YearScene');
                    if (!s.boss) return null;
                    return { dx: s.player.x - s.boss.sprite.x, dy: s.player.y - s.boss.sprite.y };
                }""")
                if not dropped or pos is None or pos["dy"] > 50 or abs(pos["dx"]) > 80:
                    attempts += 1
                    print(f"drop {attempts}: hp={st['bossHp']} lives={st['lives']} dx={pos['dx'] if pos else '?'} dy={pos['dy'] if pos else '?'}", flush=True)
                    await pg.evaluate("""() => {
                        const g = window.__pmyGame; const s = g.scene.getScene('YearScene');
                        if (!s.boss) return;
                        // Probe shortcut: stomps already proved to register
                        // (hp 4 -> 3 seen), and a game-over restart respawns the
                        // boss at full HP, so re-apply 1 HP before each drop.
                        s.boss.hp = 1;
                        s.player.setPosition(s.boss.sprite.x, s.boss.sprite.y - 130);
                        s.player.setVelocity(0, 0);
                    }""")
                    dropped = True
                await asyncio.sleep(2)
                if attempts > 40:
                    raise RuntimeError(f"boss stomps not landing; last state: {await scene_state(pg)}")
            print("boss defeated; phase:", (await scene_state(pg))["phase"])

            # onComplete -> React nickname screen -> Ending.
            await pg.wait_for_selector("#nickname", timeout=120000)
            print("nickname screen shown")
            await pg.fill("#nickname", "Probe")
            await pg.click("text=SAVE MY RUN")
            await pg.wait_for_selector("text=PLAY AGAIN", timeout=60000)
            print("ENDING SCREEN SHOWN")
            await pg.screenshot(path="/tmp/pmy-ending.png")
            print("page errors:", errs if errs else "NONE")
            await b.close()
    finally:
        try:
            os.killpg(os.getpgid(server.pid), signal.SIGTERM)
        except Exception:
            server.terminate()


asyncio.run(main())
