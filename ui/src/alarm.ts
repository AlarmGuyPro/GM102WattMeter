// SWR alarm: decides when the alarm is on, and plays the alert tone.
import { useEffect, useRef, useState } from "react";
import type { MeterStatus } from "./client";
import type { AlarmPrefs } from "./theme";

export type AlarmLevel = "none" | "warn" | "bad";

/** SWR means nothing without real forward power, so below this the alarm stays off. */
export const ALARM_MIN_FORWARD_WATTS = 1;
/** A level must hold this long before the alarm turns on, so one bad sample doesn't trip it. */
const ON_DELAY_MS = 500;
/** ... and the alarm stays on this long after the reading recovers, so it doesn't flicker. */
const OFF_DELAY_MS = 700;

/** The level the current reading calls for, before any delays. */
export function instantLevel(status: MeterStatus | null, prefs: AlarmPrefs): AlarmLevel {
  const r = status?.reading;
  if (!prefs.enabled || status?.state !== "Connected" || !r || r.swr == null) return "none";
  if (r.forward < ALARM_MIN_FORWARD_WATTS) return "none";
  if (r.swr > prefs.badAt) return "bad";
  if (r.swr > prefs.warnAt) return "warn";
  return "none";
}

/** Debounced alarm level. Rising needs ON_DELAY_MS; falling needs OFF_DELAY_MS. */
export function useSwrAlarm(status: MeterStatus | null, prefs: AlarmPrefs): AlarmLevel {
  const [level, setLevel] = useState<AlarmLevel>("none");
  const latest = useRef({ status, prefs });
  latest.current = { status, prefs };
  const pending = useRef<{ level: AlarmLevel; since: number } | null>(null);
  const shown = useRef<AlarmLevel>("none");

  useEffect(() => {
    const rank = { none: 0, warn: 1, bad: 2 } as const;
    const id = setInterval(() => {
      const want = instantLevel(latest.current.status, latest.current.prefs);
      if (want === shown.current) { pending.current = null; return; }
      const now = performance.now();
      if (pending.current?.level !== want) pending.current = { level: want, since: now };
      const delay = rank[want] > rank[shown.current] ? ON_DELAY_MS : OFF_DELAY_MS;
      if (now - pending.current.since >= delay) {
        shown.current = want;
        pending.current = null;
        setLevel(want);
      }
    }, 100);
    return () => clearInterval(id);
  }, []);
  return level;
}

/* ───────────────────────── Alert tone (Web Audio, no sound files) ───────────────────────── */

let audio: AudioContext | null = null;

function context(): AudioContext | null {
  if (audio) return audio;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try { audio = new Ctor(); } catch { return null; }
  return audio;
}

/**
 * Browsers keep audio suspended until the user has clicked or pressed a key.
 * Call once; it resumes the audio context on the first such gesture.
 */
export function unlockAudioOnGesture() {
  const resume = () => { void context()?.resume().catch(() => {}); };
  window.addEventListener("pointerdown", resume, { passive: true });
  window.addEventListener("keydown", resume);
  return () => { window.removeEventListener("pointerdown", resume); window.removeEventListener("keydown", resume); };
}

function beep(ctx: AudioContext, at: number, freq: number, length: number, volume: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  // Short fades avoid clicks at the start and end of each beep.
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + 0.012);
  gain.gain.setValueAtTime(volume, at + length - 0.03);
  gain.gain.linearRampToValueAtTime(0, at + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

/** Caution: two soft beeps. High: three sharper, higher beeps. */
export function playAlert(level: Exclude<AlarmLevel, "none">, volume: number) {
  const ctx = context();
  if (!ctx || volume <= 0) return;
  void ctx.resume().catch(() => {});
  const v = Math.min(1, volume) * 0.5; // full scale would be harsh
  const t = ctx.currentTime + 0.02;
  if (level === "warn") {
    beep(ctx, t, 660, 0.16, v);
    beep(ctx, t + 0.24, 660, 0.16, v);
  } else {
    beep(ctx, t, 988, 0.13, v);
    beep(ctx, t + 0.18, 988, 0.13, v);
    beep(ctx, t + 0.36, 1319, 0.2, v);
  }
}

/** Plays the tone when the alarm turns on or gets worse, and repeats it while SWR is high. */
export function useAlarmSound(level: AlarmLevel, prefs: AlarmPrefs) {
  const prev = useRef<AlarmLevel>("none");
  const on = prefs.sound && prefs.enabled;
  useEffect(() => {
    const was = prev.current;
    prev.current = level;
    if (!on || level === "none") return;
    if (level === "bad" || was === "none") playAlert(level, prefs.volume);
    if (level !== "bad") return;
    const id = setInterval(() => playAlert("bad", prefs.volume), 1600);
    return () => clearInterval(id);
  }, [level, on, prefs.volume]);
}
