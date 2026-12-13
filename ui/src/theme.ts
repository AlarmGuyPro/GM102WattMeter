// Display modes, light/dark themes and the user's color choices.
//
// The panel styles itself only with CSS variables. Inside Zeus the host
// supplies the base tokens (--bg-*, --fg-*, --line ...); the standalone app
// supplies them from THEMES below. The meter colors (--gm-*) always come
// from the user's preferences.

export type DisplayMode = "meters" | "bars" | "antique" | "nixie";
export type ThemeMode = "dark" | "light" | "system";
export type ColorKey = "fwd" | "refl" | "good" | "warn" | "bad";
export type PresetId = "studio" | "ocean" | "shack" | "contrast";

export interface Prefs {
  display: DisplayMode;
  theme: ThemeMode;
  preset: PresetId;
  /** Colors the user picked over the preset's. */
  colors: Partial<Record<ColorKey, string>>;
  /** Size of text and controls (header, settings, debug). The meters always fit the window. */
  uiScale: number;
  /** Keep the app window above other windows (standalone app only). */
  alwaysOnTop: boolean;
  /** Minimizing hides the window to an icon in the system tray (Windows only). */
  minimizeToTray: boolean;
  alarm: AlarmPrefs;
  /** Speak readings and alarms to screen readers. */
  announce: boolean;
}

export interface AlarmPrefs {
  enabled: boolean;
  /** SWR above this pulses the caution color. */
  warnAt: number;
  /** SWR above this pulses the high color and repeats the tone. */
  badAt: number;
  sound: boolean;
  /** 0 to 1. */
  volume: number;
}

export const UI_SCALES = [0.9, 1, 1.25, 1.5, 1.75, 2];
export const DEFAULT_ALARM: AlarmPrefs = { enabled: true, warnAt: 2.5, badAt: 3.0, sound: true, volume: 0.5 };

export const DEFAULT_PREFS: Prefs = {
  display: "meters", theme: "dark", preset: "studio", colors: {},
  uiScale: 1, alwaysOnTop: false, minimizeToTray: false, alarm: DEFAULT_ALARM, announce: true,
};

export const DISPLAY_MODES: { id: DisplayMode; label: string }[] = [
  { id: "meters", label: "Meters" },
  { id: "bars", label: "Bar Graphs" },
  { id: "antique", label: "Antique" },
  { id: "nixie", label: "Nixie" },
];

export const COLOR_LABELS: Record<ColorKey, string> = {
  fwd: "Forward", refl: "Reflected", good: "SWR Good", warn: "SWR Caution", bad: "SWR High",
};

export const PRESETS: Record<PresetId, { name: string } & Record<ColorKey, string>> = {
  studio: { name: "Studio", fwd: "#2dd4bf", refl: "#f59e0b", good: "#34d399", warn: "#fbbf24", bad: "#f87171" },
  ocean: { name: "Ocean", fwd: "#60a5fa", refl: "#f472b6", good: "#22d3ee", warn: "#fde047", bad: "#fb7185" },
  shack: { name: "Shack", fwd: "#fb923c", refl: "#facc15", good: "#a3e635", warn: "#fbbf24", bad: "#ef4444" },
  contrast: { name: "High Contrast", fwd: "#ffffff", refl: "#ffd400", good: "#00e676", warn: "#ffd400", bad: "#ff3b30" },
};

export const SWATCHES: Record<ColorKey, string[]> = {
  fwd: ["#2dd4bf", "#60a5fa", "#a78bfa", "#f472b6", "#fb923c", "#ffffff"],
  refl: ["#f59e0b", "#f97316", "#f472b6", "#facc15", "#a78bfa", "#94a3b8"],
  good: ["#34d399", "#22d3ee", "#a3e635", "#60a5fa", "#2dd4bf", "#00e676"],
  warn: ["#fbbf24", "#fde047", "#fb923c", "#f59e0b", "#eab308", "#ffd400"],
  bad: ["#f87171", "#ef4444", "#fb7185", "#e11d48", "#ff3b30", "#c026d3"],
};

/** Base tokens for the standalone app (Zeus supplies its own). */
export const THEMES: Record<"dark" | "light", Record<string, string>> = {
  dark: {
    "--bg-0": "#080b0f", "--bg-1": "#0b0f14", "--bg-2": "#11171f", "--bg-3": "#1e2834", "--bg-inset": "#0d1218",
    "--fg-0": "#f2f6fa", "--fg-1": "#e8eef4", "--fg-2": "#93a1af", "--fg-3": "#7b8895",
    "--line": "#222b36", "--line-strong": "#3a4552",
    "--accent": "#3d8bfd", "--accent-bright": "#6ea8ff", "--ok": "#34d399", "--amber": "#fbbf24", "--tx": "#f87171",
    "--gm-track": "#1e2731", "--gm-ok-bg": "#10251f", "--gm-ok-fg": "#6ee7b7",
    // Antique
    "--gm-wood": "#24160d", "--gm-face": "#e6bd72", "--gm-ink": "#3a230e", "--gm-mirror": "#c9a35c",
    "--gm-needle": "#1c1008", "--gm-brass": "#b8913f", "--gm-brass-dark": "#6e5220", "--gm-brass-light": "#e2c27a",
    "--gm-engrave": "#d9b77a", "--gm-face-glow": "inset 0 0 40px rgba(255,170,60,.55)",
    // Nixie
    "--gm-panel": "#08090b", "--gm-plinth": "#121418",
  },
  light: {
    "--bg-0": "#e6eaf0", "--bg-1": "#eef1f5", "--bg-2": "#ffffff", "--bg-3": "#e3e7ec", "--bg-inset": "#f5f7fa",
    "--fg-0": "#0b1220", "--fg-1": "#101828", "--fg-2": "#4b5565", "--fg-3": "#5f6b7a",
    "--line": "#dde2e8", "--line-strong": "#b7c0ca",
    "--accent": "#1f6feb", "--accent-bright": "#0b5bd3", "--ok": "#059669", "--amber": "#b45309", "--tx": "#dc2626",
    "--gm-track": "#e6eaef", "--gm-ok-bg": "#dcfce7", "--gm-ok-fg": "#166534",
    "--gm-wood": "#8b5a33", "--gm-face": "#f3ead3", "--gm-ink": "#2b1d10", "--gm-mirror": "#b9b4a8",
    "--gm-needle": "#111111", "--gm-brass": "#c9a04a", "--gm-brass-dark": "#7a5a24", "--gm-brass-light": "#ecd08e",
    "--gm-engrave": "#f6e7c8", "--gm-face-glow": "inset 0 2px 8px rgba(0,0,0,.25)",
    "--gm-panel": "#d9dde2", "--gm-plinth": "#c7ccd2",
  },
};

/** Very light colors vanish on a white background; light mode swaps them for a readable shade. */
function readableOnLight(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum < 0.72) return hex;
  const k = 0.55; // darken
  const h = (v: number) => Math.round(v * k).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function meterColors(prefs: Prefs, dark: boolean): Record<ColorKey, string> {
  const base = PRESETS[prefs.preset] ?? PRESETS.studio;
  const out = {} as Record<ColorKey, string>;
  for (const k of Object.keys(COLOR_LABELS) as ColorKey[]) {
    const v = prefs.colors[k] ?? base[k];
    out[k] = dark ? v : readableOnLight(v);
  }
  return out;
}

/** CSS variables for the panel root. */
export function themeVars(prefs: Prefs, dark: boolean, includeBase: boolean): Record<string, string> {
  const c = meterColors(prefs, dark);
  const raw = meterColors(prefs, true);
  return {
    ...(includeBase ? THEMES[dark ? "dark" : "light"] : {}),
    colorScheme: dark ? "dark" : "light",
    "--gm-fwd": c.fwd, "--gm-refl": c.refl, "--gm-good": c.good, "--gm-warn": c.warn, "--gm-bad": c.bad,
    // The alarm frame uses the colors as picked, not the darker light-mode shades: it must stand out.
    "--gm-alarm-warn": raw.warn, "--gm-alarm-bad": raw.bad,
  };
}

export function sanitizePrefs(raw: unknown): Prefs {
  const p = (raw && typeof raw === "object" ? raw : {}) as Partial<Prefs>;
  const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
  const colors: Prefs["colors"] = {};
  if (p.colors && typeof p.colors === "object")
    for (const k of Object.keys(COLOR_LABELS) as ColorKey[]) if (isHex(p.colors[k])) colors[k] = p.colors[k];
  return {
    display: DISPLAY_MODES.some((m) => m.id === p.display) ? p.display! : DEFAULT_PREFS.display,
    theme: p.theme === "light" || p.theme === "dark" || p.theme === "system" ? p.theme : DEFAULT_PREFS.theme,
    preset: p.preset && p.preset in PRESETS ? p.preset : DEFAULT_PREFS.preset,
    colors,
    uiScale: typeof p.uiScale === "number" && UI_SCALES.includes(p.uiScale) ? p.uiScale : 1,
    alwaysOnTop: p.alwaysOnTop === true,
    minimizeToTray: p.minimizeToTray === true,
    alarm: sanitizeAlarm(p.alarm),
    announce: p.announce !== false,
  };
}

function sanitizeAlarm(raw: unknown): AlarmPrefs {
  const a = (raw && typeof raw === "object" ? raw : {}) as Partial<AlarmPrefs>;
  const num = (v: unknown, lo: number, hi: number, dflt: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
  const warnAt = Math.round(num(a.warnAt, 1.2, 9.5, DEFAULT_ALARM.warnAt) * 10) / 10;
  // The high threshold is always above the caution one.
  const badAt = Math.max(Math.round(num(a.badAt, 1.3, 10, DEFAULT_ALARM.badAt) * 10) / 10, Math.round((warnAt + 0.1) * 10) / 10);
  return {
    enabled: a.enabled !== false,
    warnAt, badAt,
    sound: a.sound !== false,
    volume: num(a.volume, 0, 1, DEFAULT_ALARM.volume),
  };
}
