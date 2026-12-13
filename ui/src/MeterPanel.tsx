import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LiveRegion, spokenReading, useAnnouncer, useReadingAnnouncements } from "./a11y";
import { unlockAudioOnGesture, useAlarmSound, useSwrAlarm } from "./alarm";
import { isSimulator, type MeterClient, type MeterStatus, type PortInfo } from "./client";
import { DebugPage } from "./debug";
import { fmtSwr } from "./geometry";
import { AboutTab, AlertsTab, AppearanceTab, MeterTab } from "./settings";
import { CSS, ROOT, c } from "./styles";
import { DEFAULT_PREFS, DISPLAY_MODES, sanitizePrefs, themeVars, type Prefs } from "./theme";
import { AntiqueView, BarsView, FitStage, MetersView, NixieView, StripView } from "./views";

type Page = "meter" | "debug";
type DrawerTab = "meter" | "appearance" | "alerts" | "about";
/** How much chrome the window has room for. */
type Layout = "full" | "compact" | "strip";

/** Design widths the views are laid out at before being scaled to fit: [landscape, portrait]. */
const STAGE: Record<Prefs["display"] | "strip", [number, number]> = {
  meters: [900, 520], bars: [900, 520], antique: [880, 440], nixie: [760, 520], strip: [360, 190],
};
/** How often the port list refreshes by itself while nothing is connected. */
const PORT_POLL_MS = 3000;

function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable);

/** The top-bar theme button steps through these in order. */
const THEME_CYCLE: Record<Prefs["theme"], Prefs["theme"]> = { light: "dark", dark: "system", system: "light" };
const THEME_NAMES: Record<Prefs["theme"], string> = { light: "Light", dark: "Dark", system: "Follow Desktop" };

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
  if (p.name === "Simulator") return "Simulator (no hardware)";
  if (isSimulator(p.name)) return `${p.name}, to try the alarm`;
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
  const [canPin, setCanPin] = useState(false);
  const [canTray, setCanTray] = useState(false);
  const systemDark = useSystemDark();
  const extras = client.extras;
  const [rootRef, rootSize] = useElementSize<HTMLDivElement>();
  const settingsButton = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const { message, say } = useAnnouncer();

  useEffect(() => client.subscribe((s) => { setStatus(s); setLinkLost(false); }, () => setLinkLost(true)), [client]);

  useEffect(() => {
    client.loadPrefs().then((p) => { if (p) setPrefs(sanitizePrefs(p)); }).catch(() => {}).finally(() => { prefsLoaded.current = true; });
  }, [client]);

  const updatePrefs = useCallback((p: Prefs) => {
    setPrefs(p);
    if (prefsLoaded.current) client.savePrefs(p).catch(() => {});
  }, [client]);

  // Always-on-top is a property of the app window, so the app applies it.
  useEffect(() => { extras?.appInfo().then((i) => { setCanPin(i.hasWindow === true); setCanTray(i.canTray === true); }).catch(() => {}); }, [extras]);
  useEffect(() => { if (canTray) extras?.setTray(prefs.minimizeToTray).catch(() => {}); }, [extras, canTray, prefs.minimizeToTray]);
  useEffect(() => { if (canPin) extras?.setAlwaysOnTop(prefs.alwaysOnTop).catch(() => {}); }, [extras, canPin, prefs.alwaysOnTop]);

  // Report the page's memory use every few minutes; it goes into the diagnostics zip's memory history.
  useEffect(() => {
    if (!extras) return;
    const report = () => {
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory; // Chromium only
      extras.reportUiStats({
        jsHeapMb: mem ? Math.round(mem.usedJSHeapSize / 104857.6) / 10 : null,
        domNodes: document.getElementsByTagName("*").length,
        uptimeMinutes: Math.round(performance.now() / 6000) / 10,
      }).catch(() => {});
    };
    const first = setTimeout(report, 30_000);
    const id = setInterval(report, 4 * 60_000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [extras]);

  const knownPorts = useRef<Set<string> | null>(null);
  const refreshPorts = useCallback(async (quiet = false) => {
    try {
      const list = await client.listPorts(!quiet);
      // A port that wasn't there last time was just plugged in: select it and say so.
      const before = knownPorts.current;
      const added = before ? list.filter((p) => !before.has(p.name)) : [];
      knownPorts.current = new Set(list.map((p) => p.name));
      const fresh = added.find((p) => p.likelyMeter) ?? added[0];
      setPorts((old) => (old.length === list.length && old.every((p, i) => p.name === list[i].name && p.description === list[i].description) ? old : list));
      setPort((cur) => (fresh ? fresh.name : cur && list.some((p) => p.name === cur) ? cur
        : list.find((p) => p.likelyMeter)?.name ?? list.find((p) => !isSimulator(p.name))?.name ?? list[0]?.name ?? ""));
      if (fresh) say(`New port found: ${portLabel(fresh)}.`);
    } catch (e) { if (!quiet) setError(errText(e)); }
  }, [client, say]);
  useEffect(() => { void refreshPorts(); }, [refreshPorts]);

  // Show the connected port in the picker even if it vanished from the list.
  useEffect(() => { if (status?.port && status.state !== "Disconnected") setPort(status.port); }, [status?.port, status?.state]);

  const active = status != null && status.state !== "Disconnected";
  const live = status?.state === "Connected" && status.reading != null;
  const dark = prefs.theme === "system" ? systemDark : prefs.theme === "dark";

  // While nothing is connected, keep the port list current so a meter that is
  // plugged in shows up by itself.
  useEffect(() => {
    if (active || busy) return;
    const id = setInterval(() => { if (!document.hidden) void refreshPorts(true); }, PORT_POLL_MS);
    return () => clearInterval(id);
  }, [active, busy, refreshPorts]);

  // SWR alarm: edge pulse, tone and spoken warning.
  const alarm = useSwrAlarm(status, prefs.alarm);
  useAlarmSound(alarm, prefs.alarm);
  useReadingAnnouncements(status, alarm, prefs.announce, say);
  useEffect(() => unlockAudioOnGesture(), []);

  // Keyboard: R reads the values aloud, M mutes the tone, Esc closes settings.
  const latest = useRef({ status, prefs, drawer, page });
  latest.current = { status, prefs, drawer, page };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { status: st, prefs: pf, drawer: dr, page: pg } = latest.current;
      if (e.key === "Escape" && dr) { setDrawer(null); return; }
      if (e.key === "Escape" && pg === "debug" && !isTyping(e.target)) { setPage("meter"); return; }
      if (e.ctrlKey || e.altKey || e.metaKey || isTyping(e.target)) return;
      if (e.key === "r" || e.key === "R") { e.preventDefault(); say(spokenReading(st), true); }
      else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        updatePrefs({ ...pf, alarm: { ...pf.alarm, sound: !pf.alarm.sound } });
        say(pf.alarm.sound ? "Alert tone muted." : "Alert tone on.");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [say, updatePrefs]);

  // Settings is a dialog: focus moves into it when it opens and back to its button when it closes.
  const drawerOpen = drawer !== null;
  const wasOpen = useRef(false);
  useEffect(() => {
    if (drawerOpen) drawerRef.current?.focus();
    else if (wasOpen.current) settingsButton.current?.focus({ preventScroll: true });
    wasOpen.current = drawerOpen;
  }, [drawerOpen]);

  // Pick how much chrome fits. Sizes are in the user's text scale.
  const w = rootSize.w / prefs.uiScale, h = rootSize.h / prefs.uiScale;
  const layout: Layout = rootSize.w === 0 ? "full"
    : active && page === "meter" && (w < 400 || h < 260) ? "strip"
    : w < 700 || h < 470 ? "compact" : "full";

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
    Connected: "Connected", Connecting: "Connecting…", Stale: "No Data", Error: "Can't Open Port", Disconnected: "Not Connected",
  };
  const state = linkLost ? "Error" : status?.state ?? "Disconnected";
  const viewId = layout === "strip" ? "strip" : prefs.display;
  const View = { meters: MetersView, bars: BarsView, antique: AntiqueView, nixie: NixieView, strip: StripView }[viewId];
  // The alarm outlasts the reading by a moment; keep showing the SWR that caused it.
  const alarmSwr = useRef("");
  if (status?.reading?.swr != null && status.reading.forward >= 1) alarmSwr.current = fmtSwr(status.reading.swr);
  const toggleSound = () => updatePrefs({ ...prefs, alarm: { ...prefs.alarm, sound: !prefs.alarm.sound } });

  return (
    <div ref={rootRef} className={ROOT} data-live={live} data-theme={dark ? "dark" : "light"} data-layout={layout} data-alarm={alarm}
         style={{ ...themeVars(prefs, dark, !hostTheme), "--gm-zoom": String(prefs.uiScale) } as React.CSSProperties}>
      <style>{CSS}</style>
      <LiveRegion message={message} />

      <header className={c("header")} inert={drawerOpen}>
        <h1 className={c("title")}>GM-102</h1>
        <span className={c("pill")} data-state={state} role="status">
          <span className={c("dot")} aria-hidden />
          {linkLost ? "App Not Responding" : stateLabel[state]}
          {active && status?.port ? ` · ${status.port}` : ""}
        </span>
        {active && <button className={c("btn", "disconnect")} data-small disabled={busy} onClick={() => run(() => client.disconnect())}>Disconnect</button>}
        <span className={c("spacer")} />
        {page === "debug" && (
          <button className={c("btn", "back-btn")} data-primary onClick={() => setPage("meter")}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
            Back to Meters
          </button>
        )}
        {page === "meter" && (
          <div className={c("tabs")} role="group" aria-label="Display Mode">
            {DISPLAY_MODES.map((m) => (
              <button key={m.id} className={c("tab")} aria-pressed={prefs.display === m.id} onClick={() => updatePrefs({ ...prefs, display: m.id })}>{m.label}</button>
            ))}
          </div>
        )}
        {prefs.alarm.enabled && (
          <button className={c("icon-btn")} onClick={toggleSound} aria-pressed={!prefs.alarm.sound} aria-keyshortcuts="M"
                  aria-label="Mute alert tone" title={prefs.alarm.sound ? "Mute alert tone (M)" : "Alert tone is muted (M)"}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 20a2 2 0 0 0 4 0" />
              {!prefs.alarm.sound && <path d="M3 3l18 18" />}
            </svg>
          </button>
        )}
        <button className={c("icon-btn", "theme-btn")} onClick={() => updatePrefs({ ...prefs, theme: THEME_CYCLE[prefs.theme] })}
                aria-label={`Theme: ${THEME_NAMES[prefs.theme]}. Switch to ${THEME_NAMES[THEME_CYCLE[prefs.theme]]}`}
                title={`Theme: ${THEME_NAMES[prefs.theme]} (click for ${THEME_NAMES[THEME_CYCLE[prefs.theme]]})`}>
          {prefs.theme === "light"
            ? <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
            : prefs.theme === "dark"
              ? <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
              : <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>}
        </button>
        {extras && (
          <button className={c("icon-btn")} aria-pressed={page === "debug"} aria-label="Debug" title="Debug"
                  onClick={() => { setPage(page === "debug" ? "meter" : "debug"); void refreshPorts(); }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><rect x="8" y="6" width="8" height="14" rx="4" /><path d="M12 6V4M8 11H4M20 11h-4M8 16H4M20 16h-4M9 4l1.5 2M15 4l-1.5 2" /></svg>
          </button>
        )}
        <button ref={settingsButton} className={c("icon-btn")} aria-expanded={drawerOpen} aria-haspopup="dialog" aria-label="Settings" title="Settings" onClick={() => setDrawer(drawer ? null : "meter")}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
        </button>
      </header>

      <div className={c("scroll")} inert={drawerOpen}>
        <button className={c("sr-only", "read-btn")} aria-keyshortcuts="R" onClick={() => say(spokenReading(status), true)}>Read the current values aloud (R)</button>
        {!active && (
          <div className={c("connect", "zoomed")}>
            <label htmlFor="gm102-port" className={c("label")}>Port</label>
            <select id="gm102-port" className={c("select")} value={port} disabled={busy} onChange={(e) => setPort(e.target.value)}>
              {ports.length === 0 && <option value="">No serial ports found</option>}
              {ports.map((p) => <option key={p.name} value={p.name}>{portLabel(p)}</option>)}
            </select>
            <button className={c("btn")} data-primary disabled={busy || !port} onClick={() => run(() => client.connect(port))}>Connect</button>
            <button className={c("btn")} disabled={busy} onClick={() => void refreshPorts()} title="The list also refreshes by itself every few seconds">Rescan</button>
            {extras && <button className={c("btn")} disabled={busy} onClick={() => void autoDetect()} title="Try each port and connect to the one that answers like a GM-102">{busy ? "Searching…" : "Auto-Detect"}</button>}
          </div>
        )}
        {probeNotes && !active && (
          <div className={c("banner", "zoomed")} data-kind="warn" role="status">No GM-102 found.<small>{probeNotes.join(" · ") || "No serial ports to try."}</small></div>
        )}
        {error && <div className={c("banner", "zoomed")} data-kind="error" role="alert">{error}</div>}
        {status?.state === "Error" && status.error && (
          <div className={c("banner", "zoomed")} data-kind="error" role="alert">{status.error}<small>Retrying every 2 seconds. Check the USB cable and that no other program has the port open.</small></div>
        )}
        {status?.state === "Stale" && (
          <div className={c("banner", "zoomed")} data-kind="warn" role="status">The port is open but the meter has stopped sending.<small>Check that the meter is powered. The Debug page shows what's arriving.</small></div>
        )}

        {page === "debug" && extras
          ? <DebugPage extras={extras} status={status} ports={ports} onRescan={() => void refreshPorts()} connected={status?.state === "Connected" || status?.state === "Stale"} />
          : <FitStage key={viewId} wide={STAGE[viewId][0]} narrow={STAGE[viewId][1]}><View status={status} /></FitStage>}
      </div>

      {/* Alarm: a pulsing frame around the window. The spoken warning comes from the live region. */}
      {alarm !== "none" && (
        <>
          <div className={c("alarm-frame")} data-level={alarm} aria-hidden />
          <div className={c("alarm-chip")} data-level={alarm} aria-hidden>
            SWR {alarmSwr.current} · above {(alarm === "bad" ? prefs.alarm.badAt : prefs.alarm.warnAt).toFixed(1)}
          </div>
        </>
      )}

      {drawer && (
        <>
          <button className={c("scrim")} aria-label="Close settings" tabIndex={-1} onClick={() => setDrawer(null)} />
          <aside ref={drawerRef} className={c("drawer")} role="dialog" aria-modal="true" aria-label="Settings" tabIndex={-1}>
            <div className={c("drawer-head")}>
              <h2>Settings</h2>
              <button className={c("icon-btn")} aria-label="Close settings" onClick={() => setDrawer(null)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            <div className={c("drawer-tabs")}>
              <div className={c("tabs")} role="tablist" aria-label="Settings sections">
                <button role="tab" className={c("tab")} aria-selected={drawer === "meter"} onClick={() => setDrawer("meter")}>Meter</button>
                <button role="tab" className={c("tab")} aria-selected={drawer === "appearance"} onClick={() => setDrawer("appearance")}>Appearance</button>
                <button role="tab" className={c("tab")} aria-selected={drawer === "alerts"} onClick={() => setDrawer("alerts")}>Alerts</button>
                {extras && <button role="tab" className={c("tab")} aria-selected={drawer === "about"} onClick={() => setDrawer("about")}>About</button>}
              </div>
            </div>
            <div className={c("drawer-body")} role="tabpanel" aria-label={drawer}>
              {drawer === "meter" && <MeterTab client={client} settings={status?.settings ?? null} enabled={live} />}
              {drawer === "appearance" && <AppearanceTab prefs={prefs} onChange={updatePrefs} dark={dark} canPin={canPin} canTray={canTray} />}
              {drawer === "alerts" && <AlertsTab prefs={prefs} onChange={updatePrefs} />}
              {drawer === "about" && extras && <AboutTab extras={extras} />}
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
