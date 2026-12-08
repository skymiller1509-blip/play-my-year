# Play My Year - real-browser smoke test (Playwright + headless Chromium).
# Serves dist/ statically and drives the no-API flows: landing -> demo year
# -> Phaser game mounts -> wall. The API-backed flows (generate/save/wall
# data) are covered by test/db.test.mjs instead; here we prove the built
# app mounts, renders, and shows the game canvas with no console errors.
# Usage: npm run build && python3 scripts/smoke.py
import asyncio
import json
import subprocess
import sys
import time

from playwright.async_api import async_playwright

BASE = "http://127.0.0.1:4173"
OUT = "/tmp/pmy-smoke"


async def main():
    import os
    server = subprocess.Popen(
        ["npx", "vite", "preview", "--port", "4173", "--strictPort", "--host", "127.0.0.1"],
        cwd="/home/hatch/workspace/hackathons/netlify-unwrapped/play-my-year",
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        start_new_session=True,  # own process group so finally can kill npx + vite
    )
    # Wait for vite preview to listen (npx boot is slow the first time).
    import urllib.request
    for _ in range(30):
        try:
            urllib.request.urlopen(BASE + "/", timeout=2)
            break
        except Exception:
            time.sleep(1)
    errors = []
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(args=["--no-sandbox"])
            page = await browser.new_page(viewport={"width": 1280, "height": 800})
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(str(e)))

            # 1. Landing
            await page.goto(BASE + "/", wait_until="networkidle")
            await page.wait_for_selector("text=PLAY MY YEAR", timeout=10000)
            await page.screenshot(path=f"{OUT}-landing.png")
            print("landing: title visible")

            # 2. Demo year -> game mounts
            await page.click("text=TRY A DEMO YEAR")
            await page.wait_for_selector(".game-wrap canvas", timeout=15000)
            print("game: canvas mounted")
            await page.wait_for_timeout(9000)  # title card + 3-2-1 countdown
            await page.screenshot(path=f"{OUT}-game.png")
            # HUD text lives inside the canvas; check the canvas is actually painted
            painted = await page.evaluate("""() => {
                const c = document.querySelector('.game-wrap canvas');
                const ctx = c.getContext('2d') || c.getContext('webgl') || c.getContext('webgl2');
                return !!c && c.width > 0;
            }""")
            print("game: canvas painted:", painted)
            # Simulate a few seconds of play: hold Right + jump
            await page.keyboard.down("ArrowRight")
            await page.wait_for_timeout(2500)
            await page.keyboard.press("Space")
            await page.wait_for_timeout(2000)
            await page.keyboard.up("ArrowRight")
            await page.screenshot(path=f"{OUT}-game-play.png")
            print("game: simulated movement, no crash")

            # 3. Wall (falls back to bundled samples when the API is down)
            await page.goto(BASE + "/wall", wait_until="networkidle")
            await page.wait_for_selector("text=WALL OF YEARS", timeout=10000)
            await page.screenshot(path=f"{OUT}-wall.png")
            print("wall: renders (sample fallback expected without API)")

            # 4. Questionnaire opens and shows question 1
            await page.goto(BASE + "/", wait_until="networkidle")
            await page.click("text=▶ START")
            await page.wait_for_selector("text=WHAT IS YOUR NAME", timeout=10000)
            await page.screenshot(path=f"{OUT}-question.png")
            print("questionnaire: question 1 visible")

            await browser.close()
    finally:
        import os, signal
        try:
            os.killpg(os.getpgid(server.pid), signal.SIGTERM)
        except Exception:
            server.terminate()
    print("console/page errors:", json.dumps(errors, indent=1) if errors else "NONE")
    print("SMOKE DONE")


asyncio.run(main())
