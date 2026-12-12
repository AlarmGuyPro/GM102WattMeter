import { useCallback, useEffect, useRef, useState } from "react";
import { SIMULATOR, type MeterClient, type MeterStatus, type PortInfo } from "./client";
import { DebugPage } from "./debug";
import { AboutTab, AppearanceTab, MeterTab } from "./settings";
import { CSS, ROOT, c } from "./styles";
import { DEFAULT_PREFS, DISPLAY_MODES, sanitizePrefs, themeVars, type Prefs } from "./theme";
import { AntiqueView, BarsView, MetersView, NixieView } from "./views";

type Page = "meter" | "debug";
type DrawerTab = "meter" | "appearance" | "about";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function useSystemDark() {
  const query = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const [dark, setDark] = useState(query?.matches ?? true);
  useEffect(() => {
    if (!query) return;
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    query.addEventListener("change", on);
    return () => query.removeEventListener("change", on);
  }, [query]);
  return dark;
}

function portLabel(p: PortInfo) {
  if (p.name === SIMULATOR) return "Simulator (no hardware)";
  const bits = [p.likelyMeter ? "GM-102" : p.description, p.vid ? `${p.vid}:${p.pid}` : null].filter(Boolean);
  return bits.length ? `${p.name} · ${bits.join(" · ")}` : p.name;
}

/**
 * The whole GM-102 panel. `hostTheme` means the host (Zeus) supplies the base
 * design tokens; otherwise the panel sets them itself from the user's theme.
 */
export function MeterPanel({ client, hostTheme = false }: { client: MeterClient; hostTheme?: boolean }) {
  const [status, setStatus] = useState<MeterStatus | null>(null);
  const [linkLost, setLinkLost] = useState(false);
  const [ports, setPorts] = useState<PortInfo[]>([]);
  const [port, setPort] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [probeNotes, setProbeNotes] = useState<string[] | null>(null);
  const [page, setPage] = useState<Page>("meter");
  const [drawer, setDrawer] = useState<DrawerTab | null>(null);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const prefsLoaded = useRef(false);
  const systemDark = useSystemDark();
  const extras = client.extras;

  useEffect(() => client.subscribe((s) => { setStatus(s); setLinkLost(false); }, () => setLinkLost(true)), [client]);

  useEffect(() => {
    client.loadPrefs().then((p) => { if (p) setPrefs(sanitizePrefs(p)); }).catch(() => {}).finally(() => { prefsLoaded.current = true; });
  }, [client]);

  const updatePrefs = useCallback((p: Prefs) => {
    setPrefs(p);
    if (prefsLoaded.current) client.savePrefs(p).catch(() => {});
  }, [client]);

  const refreshPorts = useCallback(async () => {
    try {
      const list = await client.listPorts();
      setPorts(list);
      setPort((cur) => (cur && list.some((p) => p.name === cur) ? cur
        : list.find((p) => p.likelyMeter)?.name ?? list.find((p) => p.name !== SIMULATOR)?.name ?? list[0]?.name ?? ""));
    } catch (e) { setError(errText(e)); }
  }, [client]);
  useEffect(() => { void refreshPorts(); }, [refreshPorts]);

  // Show the connected port in the picker even if it vanished from the list.
  useEffect(() => { if (status?.port && status.state !== "Disconnected") setPort(status.port); }, [status?.port, status?.state]);

  const active = status != null && status.state !== "Disconnected";
  const live = status?.state === "Connected" && status.reading != null;
  const dark = prefs.theme === "system" ? systemDark : prefs.theme === "dark";

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await action(); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  }

  async function autoDetect() {
    if (!extras) return;
    await run(async () => {
      setProbeNotes(null);
      const res = await extras.probePorts();
      await refreshPorts();
      if (res.found) { setPort(res.found); await client.connect(res.found); }
      else setProbeNotes(res.notes);
    });
  }

  const stateLabel: Record<string, string> = {
    Connected: "Connected", Connecting: "Connecting…", Stale: "No data", Error: "Can't open port", Disconnected: "Not connected",
  };
  const state = linkLost ? "Error" : status?.state ?? "Disconnected";
  const View = { meters: MetersView, bars: BarsView, antique: AntiqueView, nixie: NixieView }[prefs.display];

  return (
    <div className={ROOT} data-live={live} data-theme={dark ? "dark" : "light"} style={themeVars(prefs, dark, !hostTheme) as React.CSSProperties}>
      <style>{CSS}</style>

      <header className={c("header")}>
        <h1 className={c("title")}>GM-102</h1>
        <span className={c("pill")} data-state={state} role="status">
          <span className={c("dot")} aria-hidden />
          {linkLost ? "App not responding" : stateLabel[state]}
          {active && status?.port ? ` · ${status.port}` : ""}
        </span>
        {active && <button className={c("btn")} data-small disabled={busy} onClick={() => run(() => client.disconnect())}>Disconnect</button>}
        <span className={c("spacer")} />
        {page === "meter" && (
          <div className={c("tabs")} role="group" aria-label="Display mode">
            {DISPLAY_MODES.map((m) => (
              <button key={m.id} className={c("tab")} aria-pressed={prefs.display === m.id} onClick={() => updatePrefs({ ...prefs, display: m.id })}>{m.label}</button>
            ))}
          </div>
        )}
        <button className={c("icon-btn")} onClick={() => updatePrefs({ ...prefs, theme: dark ? "light" : "dark" })}
                aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}>
          {dark
            ? <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
            : <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>}
        </button>
        {extras && (
          <button className={c("icon-btn")} aria-pressed={page === "debug"} aria-label="Debug" title="Debug"
                  onClick={() => { setPage(page === "debug" ? "meter" : "debug"); void refreshPorts(); }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><rect x="8" y="6" width="8" height="14" rx="4" /><path d="M12 6V4M8 11H4M20 11h-4M8 16H4M20 16h-4M9 4l1.5 2M15 4l-1.5 2" /></svg>
          </button>
        )}
        <button className={c("icon-btn")} aria-pressed={drawer !== null} aria-label="Settings" title="Settings" onClick={() => setDrawer(drawer ? null : "meter")}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
        </button>
      </header>

      <div className={c("scroll")}>
        {!active && (
          <div className={c("connect")}>
            <label htmlFor="gm102-port" className={c("label")}>Port</label>
            <select id="gm102-port" className={c("select")} value={port} disabled={busy} onChange={(e) => setPort(e.target.value)}>
              {ports.length === 0 && <option value="">No serial ports found</option>}
              {ports.map((p) => <option key={p.name} value={p.name}>{portLabel(p)}</option>)}
            </select>
            <button className={c("btn")} data-primary disabled={busy || !port} onClick={() => run(() => client.connect(port))}>Connect</button>
            <button className={c("btn")} disabled={busy} onClick={() => void refreshPorts()}>Rescan</button>
            {extras && <button className={c("btn")} disabled={busy} onClick={() => void autoDetect()} title="Try each port and connect to the one that answers like a GM-102">{busy ? "Searching…" : "Auto-detect"}</button>}
          </div>
        )}
        {probeNotes && !active && (
          <div className={c("banner")} data-kind="warn">No GM-102 found.<small>{probeNotes.join(" · ") || "No serial ports to try."}</small></div>
        )}
        {error && <div className={c("banner")} data-kind="error" role="alert">{error}</div>}
        {status?.state === "Error" && status.error && (
          <div className={c("banner")} data-kind="error">{status.error}<small>Retrying every 2 seconds. Check the USB cable and that no other program has the port open.</small></div>
        )}
        {status?.state === "Stale" && (
          <div className={c("banner")} data-kind="warn">The port is open but the meter has stopped sending.<small>Check that the meter is powered. The Debug page shows what's arriving.</small></div>
        )}

        {page === "debug" && extras
          ? <DebugPage extras={extras} status={status} ports={ports} onRescan={() => void refreshPorts()} connected={status?.state === "Connected" || status?.state === "Stale"} />
          : <View status={status} />}
      </div>

      {drawer && (
        <>
          <button className={c("scrim")} aria-label="Close settings" onClick={() => setDrawer(null)} />
          <aside className={c("drawer")} aria-label="Settings">
            <div className={c("drawer-head")}>
              <h2>Settings</h2>
              <button className={c("icon-btn")} aria-label="Close settings" onClick={() => setDrawer(null)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            <div className={c("drawer-tabs")}>
              <div className={c("tabs")} role="tablist">
                <button role="tab" className={c("tab")} aria-selected={drawer === "meter"} onClick={() => setDrawer("meter")}>Meter</button>
                <button role="tab" className={c("tab")} aria-selected={drawer === "appearance"} onClick={() => setDrawer("appearance")}>Appearance</button>
                {extras && <button role="tab" className={c("tab")} aria-selected={drawer === "about"} onClick={() => setDrawer("about")}>About</button>}
              </div>
            </div>
            <div className={c("drawer-body")} role="tabpanel">
              {drawer === "meter" && <MeterTab client={client} settings={status?.settings ?? null} enabled={live} />}
              {drawer === "appearance" && <AppearanceTab prefs={prefs} onChange={updatePrefs} dark={dark} />}
              {drawer === "about" && extras && <AboutTab extras={extras} />}
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
