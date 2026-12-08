// Play My Year — React wrapper for the Phaser game engine.
// Creates the Phaser game once, destroys it on unmount, and renders the
// touch controls + pause button around the canvas. No HUD here — the HUD
// (score, lives, time, level) is Phaser text inside the engine.

import { useEffect, useRef, useState } from "react";
import { YearGame } from "./engine";
import type { GeneratedYear } from "../lib/year";
import { stopMusic, sfxClick } from "../lib/sfx";

export interface GameProps {
  year: GeneratedYear;
  slug: string;
  ownerName: string;
  onComplete: (result: { timeMs: number; score: number }) => void;
  onExit: () => void;
}

export default function Game({ year, slug, ownerName, onComplete, onExit }: GameProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<YearGame | null>(null);
  const [paused, setPaused] = useState(false);
  // Keep the latest callbacks in refs so the Phaser instance (created once)
  // always calls the current ones.
  const cbRef = useRef({ onComplete, onExit });
  cbRef.current = { onComplete, onExit };

  useEffect(() => {
    const parent = parentRef.current;
    if (!parent) return;
    const game = new YearGame({
      parent,
      year,
      slug,
      ownerName,
      onComplete: (r) => cbRef.current.onComplete(r),
      onExit: () => cbRef.current.onExit(),
    });
    gameRef.current = game;
    return () => {
      game.destroy(true);
      gameRef.current = null;
      stopMusic();
    };
    // Intentionally run once per mount: the year/slug identify the game.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const togglePause = () => {
    const g = gameRef.current;
    if (!g) return;
    sfxClick();
    if (paused) {
      g.resumeGame();
      setPaused(false);
    } else {
      g.pauseGame();
      setPaused(true);
    }
  };

  const holdMove = (dir: -1 | 0 | 1) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      gameRef.current?.setMove(dir);
    },
    onPointerUp: () => gameRef.current?.setMove(0),
    onPointerLeave: () => gameRef.current?.setMove(0),
    onPointerCancel: () => gameRef.current?.setMove(0),
  });

  return (
    <div>
      <div className="game-wrap">
        <div ref={parentRef} />
      </div>
      <div className="touch-controls">
        <button type="button" className="btn btn-cyan" aria-label="Move left" {...holdMove(-1)}>
          ◀
        </button>
        <button
          type="button"
          className="btn btn-pink"
          aria-label="Jump"
          onPointerDown={(e) => {
            e.preventDefault();
            gameRef.current?.setJump(true);
          }}
          onPointerUp={() => gameRef.current?.setJump(false)}
          onPointerLeave={() => gameRef.current?.setJump(false)}
          onPointerCancel={() => gameRef.current?.setJump(false)}
        >
          JUMP
        </button>
        <button type="button" className="btn btn-cyan" aria-label="Move right" {...holdMove(1)}>
          ▶
        </button>
      </div>
      <div>
        <button type="button" className="btn btn-ghost" onClick={togglePause}>
          {paused ? "▶ RESUME" : "❚❚ PAUSE"}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            sfxClick();
            onExit();
          }}
        >
          QUIT
        </button>
      </div>
    </div>
  );
}
