import { useEffect, useMemo, useRef, useState } from "react";
import type { MeterClient, MeterStatus, MeterSettings, SettingTag } from "./client";
import { CSS, ROOT, c } from "./styles";

const SIMULATOR = "Simulator";

type Level = "ok" | "warn" | "bad" | undefined;

function swrLevel(swr: number | null | undefined): Level {
  if (swr == null) return undefined;
  if (swr < 1.5) return "ok";
  if (swr < 2.0) return "warn";
  return "bad";
}

function fmtWatts(w: number | null | undefined, fullScale?: number) {
  if (w == null) return "—";
  // Match the meter: 0.1 W resolution on the low scale, 1 W above it.
  return fullScale !== undefined && fullScale > 20 ? Math.round(w).toString() : w.toFixed(1);
}

/** Position on the SWR bar: 1.0 at the left, 3.0 at 85%, the rest compressed. */
function swrPos(swr: number) {
  if (swr <= 3) return ((swr - 1) / 2) * 0.85;
  return Math.min(1, 0.85 + (Math.min(swr, 10) - 3) / 7 * 0.15);
}

export function MeterPanel({ client }: { client: MeterClient }) {
  const [status, setStatus] = useState<MeterStatus | null>(null);
  const [linkLost, setLinkLost] = useState(false);
  const [ports, setPorts] = useState<string[]>([]);
  const [port, setPort] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => client.subscribe(
    (s) => { setStatus(s); setLinkLost(false); },
    () => setLinkLost(true),
  ), [client]);

  async function refreshPorts() {
    try {
      const list = await client.listPorts();
      setPorts(list);
      setPort((p) => (p && list.includes(p) ? p : list.find((x) => x !== SIMULATOR) ?? list[0] ?? ""));
    } catch (e) { setError(String(e)); }
  }
  useEffect(() => { void refreshPorts(); }, [client]);

  // Show the connected port in the picker even if it vanished from the list.
  useEffect(() => { if (status?.port && status.state !== "Disconnected") setPort(status.port); }, [status?.port, status?.state]);

  const active = status != null && status.state !== "Disconnected";
  const live = status?.state === "Connected" && status.reading != null;

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  const stateLabel: Record<string, string> = {
    Connected: "Connected", Connecting: "Connecting…", Stale: "No data", Error: "Can't open port", Disconnected: "Not connected",
  };
  const state = linkLost ? "Error" : status?.state ?? "Disconnected";

  return (
    <div className={ROOT} data-live={live}>
      <style>{CSS}</style>

      <header className={c("header")}>
        <h1 className={c("title")}>GM-102 SWR &amp; Wattmeter</h1>
        <span className={c("pill")} data-state={state} role="status">
          <span className={c("dot")} aria-hidden />
          {linkLost ? "App backend not responding" : stateLabel[state]}
          {active && status?.port ? ` · ${status.port}` : ""}
        </span>
      </header>

      <div className={c("header")}>
        <label style={{ display: "contents" }}>
          <span className={c("label")}>Port</span>
          <select className={c("select")} value={port} disabled={active || busy}
                  onChange={(e) => setPort(e.target.value)} onFocus={() => !active && void refreshPorts()}>
            {ports.length === 0 && <option value="">No serial ports found</option>}
            {ports.map((p) => <option key={p} value={p}>{p === SIMULATOR ? "Simulator (no hardware)" : p}</option>)}
          </select>
        </label>
        {active
          ? <button className={c("btn")} disabled={busy} onClick={() => run(() => client.disconnect())}>Disconnect</button>
          : <button className={c("btn")} data-primary disabled={busy || !port} onClick={() => run(() => client.connect(port))}>Connect</button>}
        <button className={c("btn")} disabled={active || busy} onClick={() => void refreshPorts()} title="Look for ports again">Rescan</button>
        <span style={{ flex: 1 }} />
        <button className={c("btn", "icon-btn")} aria-pressed={showSettings} aria-label="Meter settings"
                title="Meter settings" onClick={() => setShowSettings((v) => !v)}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
        </button>
      </div>

      {error && <div className={c("banner")} data-kind="error" role="alert">{error}</div>}
      {status?.state === "Error" && status.error && (
        <div className={c("banner")} data-kind="error">
          {status.error} Retrying every 2 seconds. Check the USB cable and that no other program has the port open.
        </div>
      )}
      {status?.state === "Stale" && (
        <div className={c("banner")}>The port is open but the meter has stopped sending. Check that the meter is powered.</div>
      )}

      <Readouts status={status} />
      <Bars status={status} />

      {showSettings && <SettingsPanel client={client} settings={status?.settings ?? null} enabled={live} />}

      <Footer status={status} />
    </div>
  );
}

function Readouts({ status }: { status: MeterStatus | null }) {
  const r = status?.reading;
  const swr = r?.swr;
  return (
    <div className={c("readouts")}>
      <div className={c("readout")}>
        <span className={c("label")}>Forward</span>
        <span className={c("value")}>{fmtWatts(r?.forward, r?.forwardFullScale)}<span className={c("unit")}>W</span></span>
        <span className={c("sub")}>peak {fmtWatts(r?.peakForward, r?.forwardFullScale)} W</span>
      </div>
      <div className={c("readout")}>
        <span className={c("label")}>Reflected</span>
        <span className={c("value")}>{fmtWatts(r?.reflected, r?.reflectedFullScale)}<span className={c("unit")}>W</span></span>
        <span className={c("sub")}>net {fmtWatts(r?.net, r?.forwardFullScale)} W</span>
      </div>
      <div className={c("readout")} data-level={swrLevel(swr)}>
        <span className={c("label")}>SWR</span>
        <span className={c("value")}>{swr == null ? "—" : swr >= 9.95 ? ">10" : swr.toFixed(2)}<span className={c("unit")}>:1</span></span>
        <span className={c("sub")}>RL {r?.returnLossDb == null ? "—" : `${r.returnLossDb.toFixed(1)} dB`}</span>
      </div>
    </div>
  );
}

function Bar({ name, fraction, peak, level, ticks }: {
  name: string; fraction: number; peak?: number | null; level?: Level; ticks: { at: number; label: string }[];
}) {
  const pct = (f: number) => `${Math.max(0, Math.min(1, f)) * 100}%`;
  return (
    <div className={c("bar-row")}>
      <span className={c("bar-name")}>{name}</span>
      <div>
        <div className={c("track")} role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={1} aria-valuenow={fraction}>
          <div className={c("fill")} data-level={level} style={{ width: pct(fraction) }} />
          {peak != null && peak > 0 && <div className={c("peak")} style={{ left: `calc(${pct(peak)} - 1px)` }} />}
        </div>
        <div className={c("ticks")}>
          {ticks.map((t) => <span key={t.label} style={{ left: pct(t.at) }}>{t.label}</span>)}
        </div>
      </div>
    </div>
  );
}

function scaleTicks(full: number) {
  return [0, 0.25, 0.5, 0.75, 1].map((f) => ({ at: f, label: `${+(full * f).toFixed(1)}` }));
}

function Bars({ status }: { status: MeterStatus | null }) {
  const r = status?.reading;
  const fFull = r?.forwardFullScale ?? 200;
  const rFull = r?.reflectedFullScale ?? 20;
  const swr = r?.swr ?? 1;
  return (
    <div className={c("bars")}>
      <Bar name={`Forward ${fFull} W`} fraction={(r?.forward ?? 0) / fFull} peak={r?.peakForward != null ? r.peakForward / fFull : null}
           ticks={scaleTicks(fFull)} />
      <Bar name={`Reflected ${rFull} W`} fraction={(r?.reflected ?? 0) / rFull} ticks={scaleTicks(rFull)} level="warn" />
      <Bar name="SWR" fraction={r?.swr == null ? 0 : swrPos(swr)} level={swrLevel(r?.swr)}
           ticks={[1, 1.5, 2, 3, 10].map((v) => ({ at: swrPos(v), label: v === 10 ? "∞" : String(v) }))} />
    </div>
  );
}

function Footer({ status }: { status: MeterStatus | null }) {
  const [rate, setRate] = useState<number | null>(null);
  const latest = useRef(status);
  latest.current = status;
  useEffect(() => {
    let last: { frames: number; t: number } | null = null;
    const id = setInterval(() => {
      const s = latest.current;
      const now = performance.now();
      const f = s?.frames ?? 0;
      setRate(last && s?.state === "Connected" && f >= last.frames ? ((f - last.frames) * 1000) / (now - last.t) : null);
      last = { frames: f, t: now };
    }, 2000);
    return () => clearInterval(id);
  }, []);
  const range = status?.settings?.MS;
  return (
    <footer className={c("footer")}>
      <span>Updates <b>{rate == null ? "—" : `${rate.toFixed(0)}/s`}</b></span>
      <span>Scale range <b>{range == null ? "—" : range === 1 ? "10/100/1K" : "20/200/2K"}</b></span>
      <span>Frames <b>{status?.frames ?? 0}</b></span>
    </footer>
  );
}

interface Choice { value: number; label: string }

function SettingsPanel({ client, settings, enabled }: { client: MeterClient; settings: MeterSettings | null; enabled: boolean }) {
  const [pending, setPending] = useState<Partial<Record<SettingTag, number>>>({});
  const [error, setError] = useState<string | null>(null);

  // A pending choice is done once the meter reports it back.
  useEffect(() => {
    if (!settings) return;
    setPending((p) => {
      const next = { ...p };
      for (const k of Object.keys(next) as SettingTag[]) if (settings[k] === next[k]) delete next[k];
      return next;
    });
  }, [settings]);

  const scales = useMemo(() => (settings?.MS === 1 ? ["10 W", "100 W", "1000 W"] : ["20 W", "200 W", "2000 W"]), [settings?.MS]);

  async function set(tag: SettingTag, value: number) {
    setError(null);
    setPending((p) => ({ ...p, [tag]: value }));
    try { await client.setSetting(tag, value); }
    catch (e) {
      setPending((p) => { const n = { ...p }; delete n[tag]; return n; });
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  function Seg({ tag, label, choices, disabled }: { tag: SettingTag; label: string; choices: Choice[]; disabled?: boolean }) {
    const current = settings?.[tag];
    return (
      <div className={c("field")}>
        <span id={`gm102-${tag}`}>{label}</span>
        <div className={c("seg")} role="group" aria-labelledby={`gm102-${tag}`}>
          {choices.map((ch) => (
            <button key={ch.value} aria-pressed={current === ch.value} data-pending={pending[tag] === ch.value ? "" : undefined}
                    disabled={!enabled || disabled} onClick={() => current !== ch.value && void set(tag, ch.value)}>
              {ch.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  function Pick({ tag, label, choices, disabled }: { tag: SettingTag; label: string; choices: Choice[]; disabled?: boolean }) {
    return (
      <label className={c("field")}>
        <span>{label}</span>
        <select className={c("select")} style={{ justifySelf: "start" }} value={pending[tag] ?? settings?.[tag] ?? ""}
                disabled={!enabled || disabled} onChange={(e) => void set(tag, Number(e.target.value))}>
          {choices.map((ch) => <option key={ch.value} value={ch.value}>{ch.label}</option>)}
        </select>
      </label>
    );
  }

  const opts = (labels: string[]) => labels.map((label, value) => ({ value, label }));
  const firmwarePeak = settings?.HP === 1;

  return (
    <section className={c("settings")} aria-label="Meter settings">
      <h2 className={c("settings-title")}>Meter settings</h2>
      <p className={c("note")}>These change the GM-102 itself, the same as its front panel.{!enabled && " Connect to the meter to change them."}</p>
      <Seg tag="MT" label="Meter face" choices={opts(["Needle", "Bar graphs", "Digital"])} />
      <Seg tag="PI" label="Needle shows" choices={opts(["Forward", "Reflected"])} />
      <Seg tag="SF" label="Forward scale" choices={opts(scales)} />
      <Seg tag="SR" label="Reflected scale" choices={opts(scales)} />
      <Seg tag="PT" label="Reading mode" choices={opts(["Normal", "Peak hold"])} />
      <Seg tag="HP" label="Peak hold type" choices={opts(["Hardware", "Firmware"])} />
      <Pick tag="HT" label="Peak hold time" disabled={!firmwarePeak}
            choices={Array.from({ length: 20 }, (_, i) => ({ value: (i + 1) * 100, label: `${(i + 1) * 100} ms` }))} />
      <Pick tag="SS" label="Screen saver"
            choices={Array.from({ length: 16 }, (_, i) => ({ value: i, label: i === 0 ? "Off" : `${i} s` }))} />
      <Seg tag="DE" label="Wake screen on" choices={opts(["Touch or power", "Touch only"])} />
      <div className={c("field")}>
        <span>Scale range</span>
        <span className={c("sub")}>{settings == null ? "—" : settings.MS === 1 ? "10 / 100 / 1000 W" : "20 / 200 / 2000 W"} (set at the meter only)</span>
      </div>
      {error && <div className={c("banner")} data-kind="error" role="alert">{error}</div>}
    </section>
  );
}
