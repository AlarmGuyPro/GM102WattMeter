// The panel talks to its backend only through MeterClient, so the same panel
// runs in the standalone app (fetch + Server-Sent Events) and, later, inside
// Zeus (callBackend).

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
  reading: Reading | null;
  settings: MeterSettings | null;
}

export interface MeterClient {
  listPorts(): Promise<string[]>;
  connect(port: string): Promise<void>;
  disconnect(): Promise<void>;
  setSetting(tag: SettingTag, value: number): Promise<void>;
  /** Calls back with every status update; returns an unsubscribe function. */
  subscribe(onStatus: (s: MeterStatus) => void, onLost: () => void): () => void;
}

/** Client for the standalone app's local HTTP API. */
export function createHttpClient(base = "/api"): MeterClient {
  async function post(path: string, body?: unknown) {
    const res = await fetch(`${base}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-GM102": "1" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      let msg = `${res.status} ${res.statusText}`;
      try { msg = (await res.json()).error ?? msg; } catch { /* not JSON */ }
      throw new Error(msg);
    }
  }

  return {
    async listPorts() {
      const res = await fetch(`${base}/ports`);
      return (await res.json()).ports as string[];
    },
    connect: (port) => post("connect", { port }),
    disconnect: () => post("disconnect"),
    setSetting: (tag, value) => post("setting", { tag, value }),
    subscribe(onStatus, onLost) {
      const es = new EventSource(`${base}/stream`);
      es.onmessage = (e) => onStatus(JSON.parse(e.data));
      es.onerror = () => onLost(); // EventSource reconnects by itself
      return () => es.close();
    },
  };
}
