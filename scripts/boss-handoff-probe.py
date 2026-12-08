# Focused probe: jump straight to level 12 and watch the boss-defeat ->
# onComplete handoff closely. NOTE: uses window.__pmyGame, which was REMOVED
# from src/game/Game.tsx after verification on 8 Dec 2026. To run it again,
# re-add the hook (see scripts/flow-probe.py header).
# Usage: npm run build && python3 scripts/boss-handoff-probe.py
import asyncio
import os
import signal
import subprocess
import sys
import time
import urllib.request

from playwright.async_api import async_playwright

BASE = "http://127.0.0.1:4179"


async def main():
    server = subprocess.Popen(
        ["npx", "vite", "preview", "--port", "4179", "--strictPort", "--host", "127.0.0.1"],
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
            pg.on("pageerror", lambda e: print("PAGEERROR:", e, flush=True))
            pg.on("console", lambda m: print("CONSOLE", m.type + ":", m.text[:200], flush=True) if m.type == "error" else None)
            await pg.goto(BASE + "/", wait_until="networkidle")
            await pg.click("text=TRY A DEMO YEAR")
            # Wait for play phase on level 1, then jump to level 12.
            for _ in range(120):
                st = await pg.evaluate("""() => {
                    const g = window.__pmyGame; if (!g) return null;
                    const s = g.scene.getScene('YearScene'); if (!s) return null;
                    return { phase: s.phase, level: s.levelIndex + 1 };
                }""")
                if st and st["phase"] == "play":
                    break
                await asyncio.sleep(1)
            print("level 1 play reached:", st, flush=True)
            await pg.evaluate("""() => {
                const g = window.__pmyGame; const s = g.scene.getScene('YearScene'); if (!s) return null;
                    s.startLevel(11);
            }""")
            for _ in range(120):
                st = await pg.evaluate("""() => {
                    const g = window.__pmyGame; if (!g) return null;
                    const s = g.scene.getScene('YearScene'); if (!s) return null;
                    return { phase: s.phase, level: s.levelIndex + 1, bossHp: s.boss ? s.boss.hp : null };
                }""")
                if st and st["phase"] == "play" and st["level"] == 12:
                    break
                await asyncio.sleep(1)
            print("level 12 play reached:", st, flush=True)
            # Drop until the boss dies (hp=1 re-applied each drop; recover
            # from game-over by restarting level 12 directly).
            for attempt in range(1, 41):
                st = await pg.evaluate("""() => {
                    const g = window.__pmyGame; const s = g.scene.getScene('YearScene'); if (!s) return null;
                    return { phase: s.phase, bossHp: s.boss ? s.boss.hp : null };
                }""")
                if st["phase"] == "complete" or st["bossHp"] is None:
                    break
                if st["phase"] == "game-over":
                    print("game over; restarting level 12", flush=True)
                    await pg.evaluate("""() => {
                        const g = window.__pmyGame; const s = g.scene.getScene('YearScene'); if (!s) return null;
                    s.lives = 3; s.score = s.scoreAtLevelStart;
                        s.physics.world.resume(); s.startLevel(11);
                    }""")
                    for _ in range(120):
                        st2 = await pg.evaluate("""() => {
                            const g = window.__pmyGame; const s = g.scene.getScene('YearScene'); if (!s) return null;
                    return { phase: s.phase, level: s.levelIndex + 1 };
                        }""")
                        if st2["phase"] == "play" and st2["level"] == 12:
                            break
                        await asyncio.sleep(1)
                    continue
                print(f"drop {attempt}: hp={st['bossHp']}", flush=True)
                await pg.evaluate("""() => {
                    const g = window.__pmyGame; const s = g.scene.getScene('YearScene');
                    if (!s.boss) return;
                    s.boss.hp = 1;
                    s.player.setPosition(s.boss.sprite.x, s.boss.sprite.y - 130);
                    s.player.setVelocity(0, 0);
                }""")
                # Wait for this drop to resolve (stomp, hurt, or game over).
                for _ in range(10):
                    await asyncio.sleep(2)
                    st2 = await pg.evaluate("""() => {
                        const g = window.__pmyGame; const s = g.scene.getScene('YearScene'); if (!s) return null;
                    return { phase: s.phase, bossHp: s.boss ? s.boss.hp : null };
                    }""")
                    if st2["phase"] != "play" or st2["bossHp"] is None:
                        break
                    pos = await pg.evaluate("""() => {
                        const g = window.__pmyGame; const s = g.scene.getScene('YearScene');
                        if (!s.boss) return null;
                        return { dy: s.player.y - s.boss.sprite.y };
                    }""")
                    if pos is None or pos["dy"] > 50:
                        break
            # Watch the handoff for 90s.
            for i in range(45):
                info = await pg.evaluate("""() => {
                    const g = window.__pmyGame; if (!g) return null;
                    const s = g.scene.getScene('YearScene'); if (!s) return null;
                    return { phase: s.phase, completed: s.completed,
                             clockNow: Math.round(s.time.now),
                             pendingEvents: s.time._active.length,
                             fps: Math.round(g.loop.actualFps),
                             nick: !!document.querySelector('#nickname'),
                             bodyHasYearComplete: document.body.innerText.includes('YEAR COMPLETE') };
                }""")
                print(f"t+{i * 2}s:", info, flush=True)
                if info and info["nick"]:
                    print("NICKNAME SCREEN REACHED", flush=True)
                    break
                await asyncio.sleep(2)
            await pg.screenshot(path="/tmp/pmy-handoff.png")
            await b.close()
    finally:
        try:
            os.killpg(os.getpgid(server.pid), signal.SIGTERM)
        except Exception:
            server.terminate()


asyncio.run(main())
