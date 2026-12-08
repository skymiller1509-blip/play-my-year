// Play My Year — app shell.
// Routes (path-based, no router dependency; netlify.toml redirects
// /play/* and /wall to /index.html):
//   "/"            landing
//   "/play/:slug"  play a saved year (or the demo / a sample year)
//   "/wall"        Wall of Years
// Flow: landing -> questions -> generating -> game -> ending.
// The Phaser engine lives in src/game/Game.tsx (parallel agent); while
// it is missing, src/components/game-shim.d.ts covers the import types.

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Game from "./game/Game";
import Landing from "./components/Landing";
import Questionnaire from "./components/Questionnaire";
import Ending, { formatTime, type LeaderboardRun } from "./components/Ending";
import Wall from "./components/Wall";
import {
  DEMO_YEAR,
  yearSchema,
  type GeneratedYear,
  type YearAnswers,
} from "./lib/year";
import { SAMPLE_YEARS } from "./lib/sampleYears";
import { isMuted, setMuted, startAudio } from "./lib/sfx";

// ---------------------------------------------------------------- routing

type Route =
  | { name: "landing" }
  | { name: "wall" }
  | { name: "play"; slug: string };

function parseRoute(pathname: string): Route {
  if (pathname === "/wall") return { name: "wall" };
  const m = pathname.match(/^\/play\/([^/]+)$/);
  if (m) return { name: "play", slug: decodeURIComponent(m[1]) };
  return { name: "landing" };
}

// ---------------------------------------------------------------- helpers

async function readError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: unknown };
    if (typeof data.error === "string" && data.error) return data.error;
  } catch {
    // Not JSON — fall through to the status message.
  }
  return `Request failed (${res.status}).`;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

interface PendingYear {
  slug: string;
  year: GeneratedYear;
  ownerName: string;
}

// ---------------------------------------------------------------- views

type View =
  | { kind: "landing" }
  | { kind: "wall" }
  | { kind: "play"; slug: string }
  | { kind: "questions"; initial?: YearAnswers }
  | { kind: "generating"; answers: YearAnswers; attempt: number }
  | {
      kind: "game";
      year: GeneratedYear;
      slug: string;
      ownerName: string;
      note?: string;
    };

function routeToView(route: Route): View {
  if (route.name === "wall") return { kind: "wall" };
  if (route.name === "play") return { kind: "play", slug: route.slug };
  return { kind: "landing" };
}

// ---------------------------------------------------------------- game loading

async function loadGame(
  slug: string,
  fallback: PendingYear | null,
): Promise<{ year: GeneratedYear; ownerName: string } | null> {
  // 1. The live database.
  try {
    const res = await fetch(`/api/get-game?slug=${encodeURIComponent(slug)}`);
    if (res.ok) {
      const data = (await res.json()) as { game?: unknown };
      const g = data.game as
        | { year?: unknown; owner_name?: unknown }
        | undefined;
      const parsed = yearSchema.safeParse(g?.year);
      if (parsed.success) {
        return {
          year: parsed.data,
          ownerName:
            typeof g?.owner_name === "string" ? g.owner_name : "Player",
        };
      }
    }
  } catch {
    // API unavailable — fall through to the bundled copies below.
  }
  // 2. A year generated moments ago in this tab (save worked, load failed).
  if (fallback && fallback.slug === slug) {
    return { year: fallback.year, ownerName: fallback.ownerName };
  }
  // 3. The bundled demo year.
  if (slug === "demo") return { year: DEMO_YEAR, ownerName: "Alex" };
  // 4. A bundled sample year.
  const sample = SAMPLE_YEARS.find((s) => s.slug === slug);
  if (sample) return { year: sample.year, ownerName: sample.owner_name };
  return null;
}

// ---------------------------------------------------------------- game screen

interface GameScreenProps {
  year: GeneratedYear;
  slug: string;
  ownerName: string;
  note?: string;
  onExit: () => void;
}

function GameScreen({ year, slug, ownerName, note, onExit }: GameScreenProps) {
  const [phase, setPhase] = useState<"playing" | "submitting" | "ending">(
    "playing",
  );
  const [gameKey, setGameKey] = useState(0);
  const [result, setResult] = useState<{
    timeMs: number;
    score: number;
  } | null>(null);
  const [nickname, setNickname] = useState(ownerName);
  const [submitting, setSubmitting] = useState(false);
  const [submitNote, setSubmitNote] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRun[] | null>(
    null,
  );
  const [rank, setRank] = useState<number | null>(null);

  function handleComplete(r: { timeMs: number; score: number }) {
    setResult(r);
    setPhase("submitting");
  }

  async function fetchLeaderboard(): Promise<LeaderboardRun[] | null> {
    if (slug === "local" || slug === "demo") return null;
    try {
      const res = await fetch(
        `/api/leaderboard?game_id=${encodeURIComponent(slug)}`,
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { runs?: unknown };
      return Array.isArray(data.runs)
        ? (data.runs as LeaderboardRun[])
        : null;
    } catch {
      return null;
    }
  }

  async function submitRun() {
    const name = nickname.trim();
    if (!name || !result) return;
    setSubmitting(true);
    setSubmitNote(null);
    let newRank: number | null = null;
    if (slug === "local" || slug === "demo") {
      // No database row exists for in-memory or demo years — nothing to
      // submit to. Say so plainly instead of erroring the player.
      setSubmitNote(
        "Runs are only saved for shared years, so this one is just for you.",
      );
    } else {
      try {
        const res = await fetch("/api/submit-run", {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({
            game_id: slug,
            player_name: name,
            time_ms: result.timeMs,
            score: result.score,
          }),
        });
        if (!res.ok) throw new Error(await readError(res));
        const data = (await res.json()) as { rank?: unknown };
        newRank = typeof data.rank === "number" ? data.rank : null;
      } catch (e) {
        setSubmitNote(
          e instanceof Error
            ? `Run not saved: ${e.message}`
            : "Run not saved.",
        );
      }
    }
    setLeaderboard(await fetchLeaderboard());
    setRank(newRank);
    setSubmitting(false);
    setPhase("ending");
  }

  async function skipSubmit() {
    setSubmitting(true);
    setLeaderboard(await fetchLeaderboard());
    setSubmitting(false);
    setPhase("ending");
  }

  function playAgain() {
    setGameKey((k) => k + 1);
    setResult(null);
    setLeaderboard(null);
    setRank(null);
    setSubmitNote(null);
    setPhase("playing");
  }

  if (phase === "ending" && result) {
    return (
      <Ending
        year={year}
        ownerName={ownerName}
        timeMs={result.timeMs}
        score={result.score}
        playerName={nickname.trim() || ownerName}
        slug={slug}
        leaderboard={leaderboard}
        rank={rank}
        submitNote={submitNote}
        onPlayAgain={playAgain}
        onMakeOwn={onExit}
      />
    );
  }

  if (phase === "submitting" && result) {
    return (
      <div className="panel">
        <h2>YEAR COMPLETE!</h2>
        <p>
          Time: <strong>{formatTime(result.timeMs)}</strong> — Score:{" "}
          <strong>{result.score}</strong>
        </p>
        <p>Put your name on the leaderboard.</p>
        <label className="label" htmlFor="nickname">
          YOUR NAME
        </label>
        <input
          id="nickname"
          type="text"
          value={nickname}
          maxLength={30}
          placeholder="Your name or nickname"
          onChange={(e) => setNickname(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void submitRun();
          }}
        />
        <div>
          <button
            className="btn btn-pink"
            type="button"
            onClick={() => void submitRun()}
            disabled={submitting || nickname.trim().length === 0}
          >
            {submitting ? "SAVING…" : "SAVE MY RUN"}
          </button>
          <button
            className="btn btn-ghost"
            type="button"
            onClick={() => void skipSubmit()}
            disabled={submitting}
          >
            SKIP
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="hud">
        <span>{year.title}</span>
        <span>PLAYER: {ownerName.toUpperCase()}</span>
      </div>
      {note && <p className="hint">{note}</p>}
      <div className="game-wrap">
        <Game
          key={gameKey}
          year={year}
          slug={slug}
          ownerName={ownerName}
          onComplete={handleComplete}
          onExit={onExit}
        />
      </div>
      <button className="btn btn-ghost" type="button" onClick={onExit}>
        ← QUIT TO MENU
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- play loader

interface PlayLoaderProps {
  slug: string;
  fallback: PendingYear | null;
  onPalette: (palette: string[]) => void;
  navigate: (path: string) => void;
  onExit: () => void;
}

function PlayLoader({ slug, fallback, onPalette, navigate, onExit }: PlayLoaderProps) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "ready"; year: GeneratedYear; ownerName: string }
    | { status: "error" }
  >({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    void loadGame(slug, fallback).then((loaded) => {
      if (cancelled) return;
      if (loaded) {
        onPalette(loaded.year.theme.palette);
        setState({ status: "ready", ...loaded });
      } else {
        setState({ status: "error" });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [slug, fallback, onPalette]);

  if (state.status === "loading") {
    return (
      <div>
        <p>LOADING YOUR YEAR…</p>
        <div className="progress">
          <div style={{ width: "55%" }} />
        </div>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div>
        <p className="error">No game with that link.</p>
        <p>
          The link may be mistyped, or the year was never saved. Try the
          demo, or make your own.
        </p>
        <div>
          <button
            className="btn btn-cyan"
            type="button"
            onClick={() => {
              void startAudio();
              navigate("/play/demo");
            }}
          >
            PLAY THE DEMO
          </button>
          <button className="btn btn-ghost" type="button" onClick={onExit}>
            ← MENU
          </button>
        </div>
      </div>
    );
  }

  return (
    <GameScreen
      year={state.year}
      slug={slug}
      ownerName={state.ownerName}
      onExit={onExit}
    />
  );
}

// ---------------------------------------------------------------- generating

interface GeneratingScreenProps {
  answers: YearAnswers;
  attempt: number;
  onGenerated: (year: GeneratedYear) => void;
  onDemo: () => void;
  onRetry: () => void;
  onCancel: () => void;
}

function GeneratingScreen({
  answers,
  attempt,
  onGenerated,
  onDemo,
  onRetry,
  onCancel,
}: GeneratingScreenProps) {
  const [progress, setProgress] = useState(4);
  const [error, setError] = useState<string | null>(null);
  const onGeneratedRef = useRef(onGenerated);
  onGeneratedRef.current = onGenerated;

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setProgress(4);
    const timer = window.setInterval(() => {
      setProgress((p) => Math.min(92, p + 2 + Math.random() * 5));
    }, 600);
    // The questionnaire asks best + worst month in one step; the API
    // wants both fields, so the combined answer covers both.
    const payload: YearAnswers = {
      ...answers,
      worstMonth: answers.worstMonth.trim() || answers.bestMonth.trim(),
    };
    void (async () => {
      try {
        const res = await fetch("/api/generate-year", {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(await readError(res));
        const data = (await res.json()) as { year?: unknown };
        const parsed = yearSchema.safeParse(data.year);
        if (!parsed.success) {
          throw new Error(
            "The level designer sent back a broken year. Try again.",
          );
        }
        if (!cancelled) {
          setProgress(100);
          onGeneratedRef.current(parsed.data);
        }
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof Error ? e.message : "Generation failed.",
          );
        }
      } finally {
        window.clearInterval(timer);
      }
    })();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [attempt, answers]);

  if (error) {
    return (
      <div>
        <p className="error">{error}</p>
        <p>
          The AI Gateway may not be active yet — it switches on after the
          site&apos;s first production deploy with AI enabled. Your answers
          are safe on this screen; nothing was faked.
        </p>
        <div>
          <button className="btn btn-pink" type="button" onClick={onRetry}>
            ↻ RETRY
          </button>
          <button className="btn btn-cyan" type="button" onClick={onDemo}>
            PLAY THE DEMO YEAR INSTEAD
          </button>
          <button className="btn btn-ghost" type="button" onClick={onCancel}>
            ← BACK TO QUESTIONS
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h2 className="glow-cyan">GENERATING YOUR YEAR…</h2>
      <p>
        The level designer is turning your year into 12 levels, a boss, and
        an ending. This takes a few seconds.
      </p>
      <div className="progress">
        <div style={{ width: `${progress}%` }} />
      </div>
      <p className="hint">{Math.floor(progress)}% — do not close the tab.</p>
    </div>
  );
}

// ---------------------------------------------------------------- app

export default function App() {
  const [view, setView] = useState<View>(() =>
    routeToView(parseRoute(window.location.pathname)),
  );
  const [palette, setPalette] = useState<string[] | null>(null);
  const [muted, setMutedState] = useState<boolean>(() => isMuted());
  const [pendingYear, setPendingYear] = useState<PendingYear | null>(null);

  const applyView = useCallback((next: View) => {
    setView(next);
    // Theme follows the active year; anything else uses the default palette.
    setPalette(next.kind === "game" ? next.year.theme.palette : null);
  }, []);

  const navigate = useCallback(
    (path: string) => {
      window.history.pushState(null, "", path);
      applyView(routeToView(parseRoute(path)));
    },
    [applyView],
  );

  useEffect(() => {
    const onPop = () => applyView(routeToView(parseRoute(window.location.pathname)));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [applyView]);

  const handlePalette = useCallback((p: string[]) => setPalette(p), []);

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  function goHome() {
    navigate("/");
  }

  function handleStart() {
    void startAudio();
    applyView({ kind: "questions" });
  }

  function handleDemo() {
    void startAudio();
    navigate("/play/demo");
  }

  function handleQuestionsDone(answers: YearAnswers) {
    applyView({ kind: "generating", answers, attempt: 0 });
  }

  async function handleGenerated(year: GeneratedYear, answers: YearAnswers) {
    const ownerName = answers.name.trim();
    try {
      const res = await fetch("/api/save-game", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ owner_name: ownerName, year }),
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = (await res.json()) as { slug?: unknown };
      if (typeof data.slug !== "string" || !data.slug) {
        throw new Error("Save worked but returned no link.");
      }
      setPendingYear({ slug: data.slug, year, ownerName });
      navigate(`/play/${data.slug}`);
    } catch {
      // Database unavailable (e.g. running locally with no
      // NETLIFY_DB_URL): play the year in this tab anyway.
      applyView({
        kind: "game",
        year,
        slug: "local",
        ownerName,
        note: "Not saved — database unavailable, this year lives only in this tab",
      });
    }
  }

  const themeStyle: CSSProperties | undefined = palette
    ? ({
        "--theme-1": palette[0],
        "--theme-2": palette[1],
        "--theme-3": palette[2],
      } as CSSProperties)
    : undefined;

  return (
    <div className="crt" style={themeStyle}>
      <div className="starfield" />
      <button
        className="mute-btn"
        type="button"
        onClick={toggleMute}
        aria-label={muted ? "Turn sound on" : "Mute sound"}
      >
        {muted ? "SOUND OFF" : "SOUND ON"}
      </button>
      <main className="screen">
        {view.kind === "landing" && (
          <Landing
            onStart={handleStart}
            onDemo={handleDemo}
            navigate={navigate}
          />
        )}

        {view.kind === "wall" && <Wall navigate={navigate} />}

        {view.kind === "questions" && (
          <Questionnaire
            initial={view.initial}
            onDone={handleQuestionsDone}
            onCancel={goHome}
          />
        )}

        {view.kind === "generating" && (
          <GeneratingScreen
            answers={view.answers}
            attempt={view.attempt}
            onGenerated={(year) => void handleGenerated(year, view.answers)}
            onDemo={handleDemo}
            onRetry={() =>
              applyView({
                kind: "generating",
                answers: view.answers,
                attempt: view.attempt + 1,
              })
            }
            onCancel={() =>
              applyView({ kind: "questions", initial: view.answers })
            }
          />
        )}

        {view.kind === "play" && (
          <PlayLoader
            key={view.slug}
            slug={view.slug}
            fallback={pendingYear}
            onPalette={handlePalette}
            navigate={navigate}
            onExit={goHome}
          />
        )}

        {view.kind === "game" && (
          <GameScreen
            year={view.year}
            slug={view.slug}
            ownerName={view.ownerName}
            note={view.note}
            onExit={goHome}
          />
        )}
      </main>
    </div>
  );
}
