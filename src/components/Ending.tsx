// Play My Year — ending screen: pixel fireworks (plain CSS squares, no
// canvas library), the ending headline/message, the year's one word in
// huge letters, final time and score, the leaderboard with the player's
// rank highlighted and a crown (♛) on the owner's best time, plus
// PLAY AGAIN / CHALLENGE A FRIEND / MAKE YOUR OWN.

import { useState } from "react";
import type { GeneratedYear } from "../lib/year";

export interface LeaderboardRun {
  player_name: string;
  time_ms: number;
  score: number;
  created_at?: string;
}

export function formatTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface EndingProps {
  year: GeneratedYear;
  ownerName: string;
  timeMs: number;
  score: number;
  playerName: string;
  slug: string;
  leaderboard: LeaderboardRun[] | null;
  rank: number | null;
  submitNote: string | null;
  onPlayAgain: () => void;
  onMakeOwn: () => void;
}

const FIREWORK_COLOURS = ["#ff3ea5", "#2de2e6", "#ffd319", "#7cff4f"];

interface Spark {
  left: number;
  top: number;
  size: number;
  delay: number;
  colour: string;
}

// Deterministic burst of pixel squares — same layout every render.
const SPARKS: Spark[] = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37 + 11) % 96,
  top: (i * 53 + 7) % 72,
  size: 8 + (i % 3) * 3,
  delay: (i % 9) * 0.22,
  colour: FIREWORK_COLOURS[i % FIREWORK_COLOURS.length],
}));

export default function Ending({
  year,
  ownerName,
  timeMs,
  score,
  playerName,
  slug,
  leaderboard,
  rank,
  submitNote,
  onPlayAgain,
  onMakeOwn,
}: EndingProps) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const shareable = slug !== "local";
  const playLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/play/${slug}`
      : `/play/${slug}`;

  // The leaderboard is sorted fastest-first, so the owner's first row is
  // their best time — that one gets the crown.
  const ownerBestIndex =
    leaderboard?.findIndex((r) => r.player_name === ownerName) ?? -1;

  async function copyLink() {
    setCopyFailed(false);
    try {
      await navigator.clipboard.writeText(playLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      // Clipboard API unavailable (older browsers, non-secure context):
      // fall back to the old select-and-copy trick.
      try {
        const ta = document.createElement("textarea");
        ta.value = playLink;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 3000);
      } catch {
        setCopyFailed(true);
      }
    }
  }

  return (
    <div>
      <style>{`
        .pmy-fireworks { position: relative; height: 140px; overflow: hidden; }
        .pmy-fw { position: absolute; animation: pmy-pop 1.8s ease-out infinite; }
        @keyframes pmy-pop {
          0% { transform: scale(0); opacity: 1; }
          60% { transform: scale(1.4); opacity: 1; }
          100% { transform: scale(0.6) translateY(34px); opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .pmy-fw { animation: none; opacity: 0.8; }
        }
      `}</style>

      <div className="pmy-fireworks" aria-hidden="true">
        {SPARKS.map((s, i) => (
          <span
            key={i}
            className="pmy-fw"
            style={{
              left: `${s.left}%`,
              top: `${s.top}%`,
              width: s.size,
              height: s.size,
              background: s.colour,
              animationDelay: `${s.delay}s`,
            }}
          />
        ))}
      </div>

      <h2 className="glow-yellow">{year.ending.headline}</h2>
      <p>{year.ending.message}</p>

      <div className="big-word">{year.ending.word.toUpperCase()}</div>

      <div className="panel">
        <p>
          FINAL TIME: <strong>{formatTime(timeMs)}</strong>
        </p>
        <p>
          SCORE: <strong>{score}</strong>
        </p>
        <p>
          PLAYED AS: <strong>{playerName}</strong>
        </p>
        {rank !== null && (
          <p>
            YOUR RANK: <strong>#{rank}</strong>
          </p>
        )}
        {submitNote && <p className="hint">{submitNote}</p>}
      </div>

      {leaderboard !== null && (
        <div className="panel">
          <h2>LEADERBOARD — TOP 10</h2>
          {leaderboard.length === 0 ? (
            <p>No runs on the board yet. Yours is the first.</p>
          ) : (
            leaderboard.map((r, i) => {
              const isPlayer = rank !== null && i + 1 === rank;
              const isOwnerBest = i === ownerBestIndex;
              return (
                <p
                  key={`${r.player_name}-${r.time_ms}-${i}`}
                  style={
                    isPlayer
                      ? {
                          background: "rgba(255, 211, 25, 0.15)",
                          padding: "2px 6px",
                          borderRadius: "6px",
                        }
                      : undefined
                  }
                >
                  {i + 1}. {isOwnerBest ? "♛ " : ""}
                  {r.player_name} — {formatTime(r.time_ms)} — {r.score} pts
                  {isPlayer ? "  ← YOU" : ""}
                </p>
              );
            })
          )}
        </div>
      )}

      <div>
        <button className="btn btn-pink" type="button" onClick={onPlayAgain}>
          ↻ PLAY AGAIN
        </button>
        <button
          className="btn btn-cyan"
          type="button"
          onClick={copyLink}
          disabled={!shareable}
          title={
            shareable
              ? "Copy your play link"
              : "This year lives only in this tab, so there is no link to share"
          }
        >
          {copied ? "LINK COPIED!" : "CHALLENGE A FRIEND"}
        </button>
        <button className="btn btn-ghost" type="button" onClick={onMakeOwn}>
          MAKE YOUR OWN
        </button>
      </div>
      {copyFailed && (
        <p className="hint">
          Copy did not work — here is your link: {playLink}
        </p>
      )}
      {!shareable && (
        <p className="hint">
          This year lives only in this tab, so there is no link to share.
        </p>
      )}
    </div>
  );
}
