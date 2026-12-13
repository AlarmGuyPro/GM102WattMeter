// The panel talks to its backend only through MeterClient, so the same panel
// runs in the standalone app (fetch + Server-Sent Events) and, later, inside
// Zeus (callBackend). The debug and app extras are optional: a host that
// doesn't offer them just hides those screens.

export type ConnectionState = "Disconnected" | "Connecting" | "Connected" | "Stale" | "Error";

export interface Reading {
  forward: number;
  reflected: number;
  net: number;
  swr: number | null;
  returnLossDb: number | null;
  peakForward: number | null;
  forwardFullScale: number;
  reflectedFullScale: number;
}

/** The meter's own settings by protocol tag. HT is in ms, SS in seconds; the rest are codes. */
export interface MeterSettings {
  MT: number; SF: number; SR: number; PI: number; PT: number;
  HP: number; HT: number; SS: number; DE: number; MS: number;
}

export type SettingTag = Exclude<keyof MeterSettings, "MS">;

export interface MeterStatus {
  state: ConnectionState;
  port: string | null;
  error: string | null;
  frames: number;
  lastFrameAt: string | null;
  lastRawFrame: string | null;
  discardedBytes: number;
  reading: Reading | null;
  settings: MeterSettings | null;
}

export interface PortInfo {
  name: string;
  description: string | null;
  manufacturer: string | null;
  vid: string | null;
  pid: string | null;
  serialNumber: string | null;
  likelyMeter: boolean;
}

export type TrafficKind = "Rx" | "Tx" | "Info" | "Error";
export interface TrafficEntry { seq: number; at: string; kind: TrafficKind; text: string; hex: string | null }

export interface UpdateInfo {
  current: string;
  latest: string | null;
  updateAvailable: boolean;
  releaseUrl: string | null;
  notes: string | null;
  asset: { name: string; url: string; size: number } | null;
  error: string | null;
}

export interface AppInfo { version: string; os: string; platform: string; settingsFolder: string; uiConnections?: number; hasWindow?: boolean; canTray?: boolean }

/** Extras the standalone app offers: the Debug page, diagnostics and updates. */
export interface AppExtras {
  probePorts(): Promise<{ found: string | null; notes: string[] }>;
  trafficSince(after: number): Promise<{ entries: TrafficEntry[]; recordingRx: boolean }>;
  clearTraffic(): Promise<void>;
  setRecordRx(on: boolean): Promise<void>;
  sendRaw(text: string, ending: "" | "CR" | "LF" | "CRLF"): Promise<void>;
  /** Saves the diagnostics zip and returns where it went. */
  saveDiagnostics(): Promise<string>;
  /** Shows a file the app saved in the system file browser. */
  reveal(path: string): Promise<void>;
  appInfo(): Promise<AppInfo>;
  checkUpdate(): Promise<UpdateInfo>;
  /** Downloads the latest release for this system and returns where it went. */
  downloadUpdate(): Promise<string>;
  /** Keeps the app window above other windows. Does nothing when the app runs in a browser. */
  setAlwaysOnTop(on: boolean): Promise<void>;
  /** Shows or removes the system tray icon; with it on, minimizing hides the window to the tray (Windows). */
  setTray(on: boolean): Promise<void>;
  /** The page's own memory use, recorded in the app's memory history. */
  reportUiStats(stats: { jsHeapMb: number | null; domNodes: number; uptimeMinutes: number }): Promise<void>;
}

export interface MeterClient {
  /** `fresh` looks every port's USB details up again (the Rescan button); otherwise unchanged ports come from a cache. */
  listPorts(fresh?: boolean): Promise<PortInfo[]>;
  connect(port: string): Promise<void>;
  disconnect(): Promise<void>;
  setSetting(tag: SettingTag, value: number): Promise<void>;
  /** Saved display preferences (theme, mode, colors), or null if none are saved. */
  loadPrefs(): Promise<unknown | null>;
  savePrefs(prefs: unknown): Promise<void>;
  /** Calls back with every status update; returns an unsubscribe function. */
  subscribe(onStatus: (s: MeterStatus) => void, onLost: () => void): () => void;
  extras?: AppExtras;
}

export const SIMULATOR = "Simulator";
export const isSimulator = (port: string) => port.startsWith(SIMULATOR);

/** Client for the standalone app's local HTTP API. */
export function createHttpClient(base = "/api"): MeterClient {
  async function call<T = void>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${base}/${path}`, {
      method,
      headers: method === "POST" ? { "Content-Type": "application/json", "X-GM102": "1" } : undefined,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      let msg = `${res.status} ${res.statusText}`;
      try { const j = await res.json(); msg = j.error ?? j.detail ?? j.title ?? msg; } catch { /* not JSON */ }
      throw new Error(msg);
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  return {
    async listPorts(fresh) { return (await call<{ ports: PortInfo[] }>("GET", fresh ? "ports?fresh=true" : "ports")).ports; },
    connect: (port) => call("POST", "connect", { port }),
    disconnect: () => call("POST", "disconnect"),
    setSetting: (tag, value) => call("POST", "setting", { tag, value }),
    loadPrefs: () => call<unknown>("GET", "prefs").then((p) => p ?? null),
    savePrefs: (prefs) => call("POST", "prefs", prefs),
    subscribe(onStatus, onLost) {
      const es = new EventSource(`${base}/stream`);
      es.onmessage = (e) => onStatus(JSON.parse(e.data));
      es.onerror = () => onLost(); // EventSource reconnects by itself
      return () => es.close();
    },
    extras: {
      probePorts: () => call("POST", "ports/probe"),
      trafficSince: (after) => call("GET", `debug/log?after=${after}`),
      clearTraffic: () => call("POST", "debug/clear"),
      setRecordRx: (on) => call("POST", "debug/record", { rx: on }),
      sendRaw: (text, ending) => call("POST", "debug/send", { text, ending }),
      saveDiagnostics: async () => (await call<{ path: string }>("POST", "diagnostics")).path,
      reveal: (path) => call("POST", "reveal", { path }),
      appInfo: () => call("GET", "debug/info"),
      checkUpdate: () => call("GET", "update"),
      downloadUpdate: async () => (await call<{ path: string }>("POST", "update/download")).path,
      setAlwaysOnTop: (on) => call("POST", "window/topmost", { on }),
      setTray: (on) => call("POST", "window/tray", { on }),
      reportUiStats: (stats) => call("POST", "debug/ui-stats", stats),
    },
  };
}
