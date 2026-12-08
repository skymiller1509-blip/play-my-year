// Play My Year — landing screen.
// Title, tagline, START, blinking INSERT COIN, demo button, and a strip
// of recently played years from GET /api/wall (bundled SAMPLE_YEARS
// under a "Sample years" label when the API is unavailable).

import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { SAMPLE_YEARS } from "../lib/sampleYears";

interface StripEntry {
  id: string;
  title: string;
  owner_name: string;
  plays: number | null;
  palette: string[];
}

interface LandingProps {
  onStart: () => void;
  onDemo: () => void;
  navigate: (path: string) => void;
}

function themeStyle(palette: string[]): CSSProperties {
  return {
    "--theme-1": palette[0] ?? "#ff3ea5",
    "--theme-2": palette[1] ?? "#2de2e6",
    "--theme-3": palette[2] ?? "#ffd319",
  } as CSSProperties;
}

export default function Landing({ onStart, onDemo, navigate }: LandingProps) {
  const [entries, setEntries] = useState<StripEntry[] | null>(null);
  const [isSample, setIsSample] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/wall");
        if (!res.ok) throw new Error(`wall ${res.status}`);
        const data = (await res.json()) as {
          newest?: unknown;
          mostPlayed?: unknown;
        };
        const list = Array.isArray(data.newest) ? data.newest : [];
        const mapped: StripEntry[] = list
          .filter(
            (e): e is Record<string, unknown> =>
              typeof e === "object" && e !== null,
          )
          .slice(0, 8)
          .map((e) => ({
            id: String(e.id ?? ""),
            title: String(e.title ?? "Untitled year"),
            owner_name: String(e.owner_name ?? "Player"),
            plays:
              typeof e.plays === "number" ? e.plays : null,
            palette: Array.isArray(e.palette)
              ? (e.palette as unknown[]).map(String)
              : [],
          }))
          .filter((e) => e.id !== "");
        if (!cancelled) setEntries(mapped);
      } catch {
        if (!cancelled) {
          setIsSample(true);
          setEntries(
            SAMPLE_YEARS.map((s) => ({
              id: s.slug,
              title: s.title,
              owner_name: s.owner_name,
              plays: null,
              palette: s.year.theme.palette,
            })),
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div>
      <h1 className="title">PLAY MY YEAR</h1>
      <p className="tagline">Your 2026. Now playable.</p>

      <div>
        <button className="btn btn-pink" type="button" onClick={onStart}>
          ▶ START
        </button>
      </div>
      <p className="insert-coin blink">INSERT COIN</p>

      <div>
        <button className="btn btn-cyan" type="button" onClick={onDemo}>
          TRY A DEMO YEAR
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          onClick={() => navigate("/wall")}
        >
          WALL OF YEARS
        </button>
      </div>

      <div className="panel">
        <h2>{isSample ? "SAMPLE YEARS" : "RECENTLY PLAYED"}</h2>
        {entries === null ? (
          <p>Loading the arcade shelf…</p>
        ) : entries.length === 0 ? (
          <p>
            No years on the wall yet. Be the first — press START and make
            your own.
          </p>
        ) : (
          <div className="wall-grid">
            {entries.map((e) => (
              <div
                key={e.id}
                className="cart"
                style={themeStyle(e.palette)}
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/play/${e.id}`)}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    navigate(`/play/${e.id}`);
                  }
                }}
              >
                <h3>{e.title}</h3>
                <div className="meta">by {e.owner_name}</div>
                <div className="meta">
                  {e.plays === null
                    ? "Sample year"
                    : `${e.plays} ${e.plays === 1 ? "play" : "plays"}`}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <p className="footer">
        Built with Netlify AI Gateway + Netlify Database for #NetlifyUnwrapped
      </p>
    </div>
  );
}
