// Play My Year — synthesized retro SFX with Tone.js (no audio files).
// Browsers block audio until the first tap, so the engine starts on the
// START press. Speaker choice is remembered in localStorage.
// Every effect is short so effects never overlap into noise.
//
// SAFETY: every Tone.js call is wrapped in safe(). Tone's scheduler throws
// ("Start time must be strictly greater than previous start time") when a
// note is scheduled in the past, e.g. after the AudioContext is interrupted.
// A throw inside a Phaser physics callback kills the whole game loop, so
// audio must never throw into game code. Proved 8 Dec 2026: the boss-defeat
// fanfare threw, the game froze on the victory banner, and the ending
// screen never appeared.

import * as Tone from "tone";

const MUTE_KEY = "pmy-muted";

let started = false;
let muted = typeof localStorage !== "undefined" && localStorage.getItem(MUTE_KEY) === "1";

let blipSynth: Tone.Synth | null = null;
let coinSynth: Tone.Synth | null = null;
let tickSynth: Tone.Synth | null = null;
let noiseSynth: Tone.NoiseSynth | null = null;
let musicLoop: Tone.Loop | null = null;
let musicSynth: Tone.PolySynth | null = null;
let currentTerrain = "";

/** Run a Tone.js call; a scheduler error must never break the game. */
function safe(fn: () => void): void {
  try {
    fn();
  } catch {
    /* audio glitch — the game plays on in silence */
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
  } catch {
    /* storage unavailable — ignore */
  }
  if (m) stopMusic();
}

/** Start the audio engine. Call from a user gesture (START press). */
export async function startAudio(): Promise<void> {
  if (started) return;
  try {
    await Tone.start();
    blipSynth = new Tone.Synth({ oscillator: { type: "square" }, volume: -18 }).toDestination();
    coinSynth = new Tone.Synth({ oscillator: { type: "triangle" }, volume: -14 }).toDestination();
    tickSynth = new Tone.Synth({ oscillator: { type: "sine" }, volume: -26 }).toDestination();
    noiseSynth = new Tone.NoiseSynth({ noise: { type: "white" }, volume: -16 }).toDestination();
    musicSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "square" },
      volume: -24,
    }).toDestination();
    started = true;
  } catch {
    // Audio unavailable (headless, blocked) — the game stays silent.
    started = false;
  }
}

function ok(): boolean {
  return started && !muted;
}

export function sfxHover(): void {
  if (!ok() || !blipSynth) return;
  safe(() => blipSynth!.triggerAttackRelease("E6", "32n"));
}

export function sfxClick(): void {
  if (!ok() || !coinSynth) return;
  safe(() => {
    coinSynth!.triggerAttackRelease("B5", "16n");
    coinSynth!.triggerAttackRelease("E6", "16n", Tone.now() + 0.07);
  });
}

export function sfxTick(): void {
  if (!ok() || !tickSynth) return;
  safe(() => tickSynth!.triggerAttackRelease("C7", "64n"));
}

export function sfxJump(): void {
  if (!ok() || !blipSynth) return;
  safe(() => {
    blipSynth!.triggerAttackRelease("C5", "16n");
    blipSynth!.triggerAttackRelease("G5", "16n", Tone.now() + 0.06);
  });
}

export function sfxPowerup(): void {
  if (!ok() || !coinSynth) return;
  safe(() => {
    const now = Tone.now();
    ["C5", "E5", "G5", "C6"].forEach((n, i) =>
      coinSynth!.triggerAttackRelease(n, "16n", now + i * 0.08),
    );
  });
}

export function sfxCollect(): void {
  if (!ok() || !coinSynth) return;
  safe(() => {
    coinSynth!.triggerAttackRelease("A6", "32n");
    coinSynth!.triggerAttackRelease("E7", "32n", Tone.now() + 0.05);
  });
}

export function sfxHit(): void {
  if (!ok() || !noiseSynth || !blipSynth) return;
  safe(() => {
    noiseSynth!.triggerAttackRelease("16n");
    blipSynth!.triggerAttackRelease("A2", "8n");
  });
}

export function sfxLevelComplete(): void {
  if (!ok() || !coinSynth) return;
  safe(() => {
    const now = Tone.now();
    ["C5", "E5", "G5", "C6", "G5", "C6"].forEach((n, i) =>
      coinSynth!.triggerAttackRelease(n, "16n", now + i * 0.09),
    );
  });
}

export function sfxBossAppear(): void {
  if (!ok() || !noiseSynth || !blipSynth) return;
  safe(() => {
    noiseSynth!.triggerAttackRelease("4n");
    blipSynth!.triggerAttackRelease("C3", "4n");
    blipSynth!.triggerAttackRelease("C3", "4n", Tone.now() + 0.3);
  });
}

export function sfxBossDefeated(): void {
  if (!ok() || !noiseSynth || !coinSynth) return;
  safe(() => {
    noiseSynth!.triggerAttackRelease("2n");
    const now = Tone.now();
    ["C5", "E5", "G5", "C6", "E6", "G6", "C7"].forEach((n, i) =>
      coinSynth!.triggerAttackRelease(n, "16n", now + 0.15 + i * 0.09),
    );
  });
}

// --- Chiptune loops, one feel per terrain. Quiet under the effects. ---

const TUNES: Record<string, { bpm: number; notes: string[] }> = {
  city: { bpm: 132, notes: ["C4", "E4", "G4", "A4", "G4", "E4", "D4", "E4"] },
  forest: { bpm: 112, notes: ["A3", "C4", "E4", "A4", "E4", "C4", "D4", "E4"] },
  ice: { bpm: 100, notes: ["E4", "G4", "B4", "D5", "B4", "G4", "A4", "B4"] },
  desert: { bpm: 120, notes: ["D4", "F4", "A4", "C5", "A4", "F4", "E4", "F4"] },
  space: { bpm: 96, notes: ["C4", "G3", "A3", "E4", "D4", "G3", "B3", "C4"] },
  ocean: { bpm: 104, notes: ["G3", "B3", "D4", "G4", "D4", "B3", "A3", "B3"] },
  office: { bpm: 140, notes: ["C4", "C4", "E4", "G4", "A4", "G4", "E4", "C4"] },
  night: { bpm: 90, notes: ["A3", "E4", "C4", "E4", "G4", "E4", "D4", "B3"] },
};

export function startMusic(terrain: string): void {
  if (!ok() || !musicSynth || currentTerrain === terrain) return;
  stopMusic();
  currentTerrain = terrain;
  const tune = TUNES[terrain] ?? TUNES.city;
  safe(() => {
    Tone.getTransport().bpm.value = tune.bpm;
    let step = 0;
    musicLoop = new Tone.Loop((time) => {
      const note = tune.notes[step % tune.notes.length];
      safe(() => musicSynth!.triggerAttackRelease(note, "8n", time));
      step += 1;
    }, "8n").start(0);
    Tone.getTransport().start();
  });
}

export function startBossMusic(): void {
  if (!ok() || !musicSynth) return;
  stopMusic();
  currentTerrain = "boss";
  safe(() => {
    Tone.getTransport().bpm.value = 160;
    let step = 0;
    const notes = ["A3", "A3", "C4", "A3", "E4", "D4", "C4", "A3"];
    musicLoop = new Tone.Loop((time) => {
      safe(() => musicSynth!.triggerAttackRelease(notes[step % notes.length], "8n", time));
      step += 1;
    }, "8n").start(0);
    Tone.getTransport().start();
  });
}

export function stopMusic(): void {
  if (musicLoop) {
    safe(() => {
      musicLoop!.stop();
      musicLoop!.dispose();
    });
    musicLoop = null;
  }
  safe(() => Tone.getTransport().stop());
  currentTerrain = "";
}
