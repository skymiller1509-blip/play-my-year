// Play My Year — Wall of Years: "Most played" / "Newest" tabs from
// GET /api/wall, cartridges coloured by each game's palette. Click a
// cartridge to play it. Falls back to the bundled SAMPLE_YEARS under a
// "Sample years" heading when the API is unavailable. "Seed the wall"
// POSTs /api/seed-wall (idempotent) and reloads.

import { useCallback, useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { SAMPLE_YEARS } from "../lib/sampleYears";
import { formatTime } from "./Ending";

export interface WallEntry {
  id: string;
  owner_name: string;
  title: string;
  plays: number;
  best_time_ms: number | null;
  palette: string[];
}

type Tab = "mostPlayed" | "newest";

interface WallProps {
  navigate: (path: string) => void;
}

function themeStyle(palette: string[]): CSSProperties {
  return {
    "--theme-1": palette[0] ?? "#ff3ea5",
    "--theme-2": palette[1] ?? "#2de2e6",
    "--theme-3": palette[2] ?? "#ffd319",
  } as CSSProperties;
}

function toEntry(e: unknown): WallEntry | null {
  if (typeof e !== "object" || e === null) return null;
  const r = e as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id) return null;
  return {
    id: r.id,
    owner_name: typeof r.owner_name === "string" ? r.owner_name : "Player",
    title: typeof r.title === "string" ? r.title : "Untitled year",
    plays: typeof r.plays === "number" ? r.plays : 0,
    best_time_ms:
      typeof r.best_time_ms === "number" ? r.best_time_ms : null,
    palette: Array.isArray(r.palette)
      ? (r.palette as unknown[]).map(String)
      : [],
  };
}

const SAMPLE_ENTRIES: WallEntry[] = SAMPLE_YEARS.map((s) => ({
  id: s.slug,
  owner_name: s.owner_name,
  title: s.title,
  plays: 0,
  best_time_ms: null,
  palette: s.year.theme.palette,
}));

export default function Wall({ navigate }: WallProps) {
  const [tab, setTab] = useState<Tab>("mostPlayed");
  const [mostPlayed, setMostPlayed] = useState<WallEntry[]>([]);
  const [newest, setNewest] = useState<WallEntry[]>([]);
  const [isSample, setIsSample] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seedMsg, setSeedMsg] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/wall");
      if (!res.ok) throw new Error(`Wall unavailable (${res.status}).`);
      const data = (await res.json()) as {
        mostPlayed?: unknown;
        newest?: unknown;
      };
      const mp = Array.isArray(data.mostPlayed)
        ? data.mostPlayed.map(toEntry).filter((e): e is WallEntry => e !== null)
        : [];
      const nw = Array.isArray(data.newest)
        ? data.newest.map(toEntry).filter((e): e is WallEntry => e !== null)
        : [];
      setMostPlayed(mp);
      setNewest(nw);
      setIsSample(false);
    } catch (e) {
      setIsSample(true);
      setMostPlayed(SAMPLE_ENTRIES);
      setNewest(SAMPLE_ENTRIES);
      setError(
        e instanceof Error
          ? e.message
          : "Wall unavailable — showing sample years.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function seedWall() {
    setSeeding(true);
    setSeedMsg(null);
    try {
      const res = await fetch("/api/seed-wall", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        inserted?: unknown;
        total?: unknown;
        error?: unknown;
      };
      if (!res.ok) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : `Seeding failed (${res.status}).`,
        );
      }
      const inserted = typeof data.inserted === "number" ? data.inserted : 0;
      const total = typeof data.total === "number" ? data.total : 0;
      setSeedMsg(
        `Seeded! ${inserted} new year${inserted === 1 ? "" : "s"} added. ` +
          `${total} year${total === 1 ? "" : "s"} on the wall now.`,
      );
      await load();
    } catch (e) {
      setSeedMsg(
        e instanceof Error ? `Seeding failed: ${e.message}` : "Seeding failed.",
      );
    } finally {
      setSeeding(false);
    }
  }

  const entries = tab === "mostPlayed" ? mostPlayed : newest;

  return (
    <div>
      <h1 className="title">WALL OF YEARS</h1>
      <p className="tagline">Every year, as a game. Pick one and play it.</p>

      <div className="tabs" role="tablist" aria-label="Sort the wall">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "mostPlayed"}
          className={tab === "mostPlayed" ? "tab active" : "tab"}
          onClick={() => setTab("mostPlayed")}
        >
          MOST PLAYED
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "newest"}
          className={tab === "newest" ? "tab active" : "tab"}
          onClick={() => setTab("newest")}
        >
          NEWEST
        </button>
      </div>

      {isSample && <h2 className="glow-yellow">SAMPLE YEARS</h2>}
      {error && !isSample && <p className="error">{error}</p>}
      {isSample && (
        <p className="hint">
          The live wall is unavailable right now, so these are sample years.
        </p>
      )}

      {loading ? (
        <p>Loading the wall…</p>
      ) : entries.length === 0 ? (
        <p>
          No years on the wall yet. Press SEED THE WALL below, or make your
          own from the menu.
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
                {e.plays} {e.plays === 1 ? "play" : "plays"}
              </div>
              <div className="meta">
                Best time:{" "}
                {e.best_time_ms === null ? "—" : formatTime(e.best_time_ms)}
              </div>
            </div>
          ))}
        </div>
      )}

      <div>
        <button
          className="btn btn-cyan"
          type="button"
          onClick={seedWall}
          disabled={seeding}
        >
          {seeding ? "SEEDING…" : "SEED THE WALL"}
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          onClick={() => navigate("/")}
        >
          ← MENU
        </button>
      </div>
      {seedMsg && <p>{seedMsg}</p>}
    </div>
  );
}
