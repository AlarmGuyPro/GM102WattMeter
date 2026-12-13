// The settings drawer: the meter's own settings, appearance, and about/updates.
import { useEffect, useMemo, useState } from "react";
import type { AppExtras, AppInfo, MeterClient, MeterSettings, SettingTag, UpdateInfo } from "./client";
import { c } from "./styles";
import { playAlert } from "./alarm";
import { COLOR_LABELS, DISPLAY_MODES, PRESETS, SWATCHES, UI_SCALES, meterColors, type AlarmPrefs, type ColorKey, type Prefs, type PresetId, type ThemeMode } from "./theme";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface Choice { value: number; label: string }

export function MeterTab({ client, settings, enabled }: { client: MeterClient; settings: MeterSettings | null; enabled: boolean }) {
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
      setError(errText(e));
    }
  }

  const seg = (tag: SettingTag, label: string, choices: Choice[], disabled = false) => {
    const current = settings?.[tag];
    return (
      <div className={c("field")} key={tag}>
        <span id={`gm102-${tag}`}>{label}</span>
        <div className={c("seg")} role="group" aria-labelledby={`gm102-${tag}`}>
          {choices.map((ch) => (
            <button key={ch.value} aria-pressed={current === ch.value} data-pending={pending[tag] === ch.value ? "" : undefined}
                    disabled={!enabled || disabled} onClick={() => current !== ch.value && void set(tag, ch.value)}>{ch.label}</button>
          ))}
        </div>
      </div>
    );
  };
  const pick = (tag: SettingTag, label: string, choices: Choice[], disabled = false) => (
    <label className={c("field")} key={tag}>
      <span>{label}</span>
      <select className={c("select")} value={pending[tag] ?? settings?.[tag] ?? ""} disabled={!enabled || disabled}
              onChange={(e) => void set(tag, Number(e.target.value))}>
        {settings == null && <option value="">—</option>}
        {choices.map((ch) => <option key={ch.value} value={ch.value}>{ch.label}</option>)}
      </select>
    </label>
  );
  const opts = (labels: string[]) => labels.map((label, value) => ({ value, label }));

  return (
    <>
      <p className={c("note")}>These change the GM-102 itself, the same as its own settings screen.{!enabled && " Connect to the meter to change them."}</p>
      <h3 className={c("section-title")}>Meter Display</h3>
      {seg("MT", "Meter Face", opts(["Needle", "Bars", "Digital"]))}
      {seg("PI", "Needle Shows", opts(["Forward", "Reflected"]))}
      <h3 className={c("section-title")}>Scales</h3>
      {seg("SF", "Forward Scale", opts(scales))}
      {seg("SR", "Reflected Scale", opts(scales))}
      <div className={c("field")}><span>Scale Range</span><span className={c("sub")}>{settings == null ? "—" : settings.MS === 1 ? "10 / 100 / 1000 W" : "20 / 200 / 2000 W"} (set at the meter)</span></div>
      <h3 className={c("section-title")}>Peak Hold</h3>
      {seg("PT", "Reading Mode", opts(["Normal", "Peak Hold"]))}
      {seg("HP", "Peak Hold Type", opts(["Hardware", "Firmware"]))}
      {pick("HT", "Firmware Hold Time", Array.from({ length: 20 }, (_, i) => ({ value: (i + 1) * 100, label: `${(i + 1) * 100} ms` })), settings?.HP !== 1)}
      <h3 className={c("section-title")}>Screen Saver</h3>
      {pick("SS", "Turn Screen Off After", Array.from({ length: 16 }, (_, i) => ({ value: i, label: i === 0 ? "Never" : `${i} s` })))}
      {seg("DE", "Wake Screen On", opts(["Touch or Power", "Touch Only"]))}
      {error && <div className={c("banner")} data-kind="error" role="alert">{error}</div>}
    </>
  );
}

export function AppearanceTab({ prefs, onChange, dark, canPin, canTray }: { prefs: Prefs; onChange: (p: Prefs) => void; dark: boolean; canPin: boolean; canTray: boolean }) {
  const current = meterColors(prefs, true); // compare against the unadjusted colors
  const themeOpts: { id: ThemeMode; label: string }[] = [{ id: "dark", label: "Dark" }, { id: "light", label: "Light" }, { id: "system", label: "Follow Desktop" }];
  const setColor = (k: ColorKey, hex: string) => onChange({ ...prefs, colors: { ...prefs.colors, [k]: hex.toLowerCase() } });

  return (
    <>
      <h3 className={c("section-title")}>Display</h3>
      <div className={c("field")}>
        <span id="gm102-disp">Mode</span>
        <div className={c("seg")} role="group" aria-labelledby="gm102-disp">
          {DISPLAY_MODES.map((m) => <button key={m.id} aria-pressed={prefs.display === m.id} onClick={() => onChange({ ...prefs, display: m.id })}>{m.label}</button>)}
        </div>
      </div>
      <div className={c("field")}>
        <span id="gm102-theme">Theme</span>
        <div className={c("seg")} role="group" aria-labelledby="gm102-theme">
          {themeOpts.map((t) => <button key={t.id} aria-pressed={prefs.theme === t.id} onClick={() => onChange({ ...prefs, theme: t.id })}>{t.label}</button>)}
        </div>
      </div>

      <h3 className={c("section-title")}>Size</h3>
      <label className={c("field")}>
        <span>Text and Controls</span>
        <select className={c("select")} value={prefs.uiScale} onChange={(e) => onChange({ ...prefs, uiScale: Number(e.target.value) })}>
          {UI_SCALES.map((z) => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}
        </select>
      </label>
      {canPin && (
        <label className={c("check")}>
          <input type="checkbox" checked={prefs.alwaysOnTop} onChange={(e) => onChange({ ...prefs, alwaysOnTop: e.target.checked })} />
          Keep the window on top of other windows
        </label>
      )}
      {canTray && (
        <label className={c("check")}>
          <input type="checkbox" checked={prefs.minimizeToTray} onChange={(e) => onChange({ ...prefs, minimizeToTray: e.target.checked })} />
          Minimize to the system tray
        </label>
      )}
      {canTray && prefs.minimizeToTray && (
        <p className={c("note")}>Minimizing now hides the window to an icon by the clock. Click the icon to bring it back; right-click it for Show and Exit. The SWR alarm keeps working while hidden.</p>
      )}
      <p className={c("note")}>The meters always scale to fit the window. Make the window small and it becomes a compact strip showing forward power and SWR.</p>

      <h3 className={c("section-title")}>Color Theme</h3>
      <div className={c("presets")}>
        {(Object.keys(PRESETS) as PresetId[]).map((id) => {
          const p = PRESETS[id];
          return (
            <button key={id} className={c("preset")} aria-pressed={prefs.preset === id} onClick={() => onChange({ ...prefs, preset: id, colors: {} })}>
              <span className={c("preset-strip")} aria-hidden><span style={{ background: p.fwd }} /><span style={{ background: p.refl }} /><span style={{ background: p.good }} /></span>
              {p.name}
            </button>
          );
        })}
      </div>

      <h3 className={c("section-title")}>Colors</h3>
      {(Object.keys(COLOR_LABELS) as ColorKey[]).map((k) => (
        <div className={c("field")} key={k}>
          <span>{COLOR_LABELS[k]}</span>
          <div className={c("swatches")}>
            {SWATCHES[k].map((hex) => (
              <button key={hex} className={c("swatch")} style={{ background: hex }} aria-label={`${COLOR_LABELS[k]} ${hex}`}
                      aria-pressed={current[k].toLowerCase() === hex} onClick={() => setColor(k, hex)} />
            ))}
            <label className={c("custom")} title="Pick any color" style={SWATCHES[k].includes(current[k].toLowerCase()) ? undefined : { borderStyle: "solid", background: current[k] }}>
              <span aria-hidden>+</span>
              <input type="color" aria-label={`Custom ${COLOR_LABELS[k]} color`} value={current[k]} onChange={(e) => setColor(k, e.target.value)} />
            </label>
          </div>
        </div>
      ))}
      {Object.keys(prefs.colors).length > 0 && (
        <button className={c("link-btn")} onClick={() => onChange({ ...prefs, colors: {} })}>Reset to {PRESETS[prefs.preset].name} Colors</button>
      )}
      {!dark && <p className={c("note")}>In light mode, very pale colors are shown a little darker so they stay readable.</p>}
    </>
  );
}

/** SWR alarm and screen reader options. */
export function AlertsTab({ prefs, onChange }: { prefs: Prefs; onChange: (p: Prefs) => void }) {
  const a = prefs.alarm;
  const set = (patch: Partial<AlarmPrefs>) => onChange({ ...prefs, alarm: { ...a, ...patch } });
  const thresholds = Array.from({ length: 36 }, (_, i) => Math.round((1.5 + i * 0.1) * 10) / 10); // 1.5 to 5.0
  return (
    <>
      <h3 className={c("section-title")}>SWR Alarm</h3>
      <label className={c("check")}>
        <input type="checkbox" checked={a.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
        Warn me when SWR is high
      </label>
      <label className={c("field")}>
        <span>Caution Above (Yellow Pulse)</span>
        <select className={c("select")} value={a.warnAt} disabled={!a.enabled}
                onChange={(e) => { const v = Number(e.target.value); set({ warnAt: v, badAt: Math.max(a.badAt, Math.round((v + 0.1) * 10) / 10) }); }}>
          {thresholds.map((t) => <option key={t} value={t}>{t.toFixed(1)} : 1</option>)}
        </select>
      </label>
      <label className={c("field")}>
        <span>High Above (Red Pulse)</span>
        <select className={c("select")} value={a.badAt} disabled={!a.enabled}
                onChange={(e) => { const v = Number(e.target.value); set({ badAt: v, warnAt: Math.min(a.warnAt, Math.round((v - 0.1) * 10) / 10) }); }}>
          {thresholds.filter((t) => t > 1.5).map((t) => <option key={t} value={t}>{t.toFixed(1)} : 1</option>)}
        </select>
      </label>
      <label className={c("check")}>
        <input type="checkbox" checked={a.sound} disabled={!a.enabled} onChange={(e) => set({ sound: e.target.checked })} />
        Play an alert tone
      </label>
      <label className={c("field")}>
        <span>Tone Volume</span>
        <input type="range" min={0} max={100} step={5} value={Math.round(a.volume * 100)} disabled={!a.enabled || !a.sound}
               aria-valuetext={`${Math.round(a.volume * 100)} percent`}
               onChange={(e) => set({ volume: Number(e.target.value) / 100 })} />
      </label>
      <div className={c("toolbar")}>
        <button className={c("btn")} data-small onClick={() => playAlert("warn", a.volume)}>Test Caution Tone</button>
        <button className={c("btn")} data-small onClick={() => playAlert("bad", a.volume)}>Test High Tone</button>
      </div>
      <p className={c("note")}>
        The alarm only runs while you are transmitting (1 W or more forward), and SWR must stay over the level for half a second.
        The caution tone plays once; the high tone repeats until SWR drops. The tone plays on this computer, not on the meter.
      </p>

      <h3 className={c("section-title")}>Screen Reader</h3>
      <label className={c("check")}>
        <input type="checkbox" checked={prefs.announce} onChange={(e) => onChange({ ...prefs, announce: e.target.checked })} />
        Speak the reading when I key up, and speak alarms
      </label>
      <p className={c("note")}>
        Press <kbd>R</kbd> at any time to hear the current forward power, reflected power and SWR. Press <kbd>M</kbd> to mute or unmute the alert tone.
        <kbd>Esc</kbd> closes this panel.
      </p>
    </>
  );
}

export function AboutTab({ extras }: { extras: AppExtras }) {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { extras.appInfo().then(setInfo).catch(() => {}); }, [extras]);

  async function check() {
    setBusy(true); setError(null);
    try { setUpdate(await extras.checkUpdate()); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  }
  async function download() {
    setBusy(true); setError(null);
    try { setSaved(await extras.downloadUpdate()); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  }

  return (
    <>
      <dl className={c("kv")}>
        <dt>Version</dt><dd>{info?.version ?? "…"}</dd>
        <dt>System</dt><dd>{info ? `${info.os} (${info.platform})` : "…"}</dd>
        <dt>Settings Folder</dt><dd>{info?.settingsFolder ?? "…"}</dd>
      </dl>
      <h3 className={c("section-title")}>Updates</h3>
      <div className={c("toolbar")}>
        <button className={c("btn")} onClick={() => void check()} disabled={busy}>{busy && !update ? "Checking…" : "Check for Updates"}</button>
        {update?.updateAvailable && update.asset && (
          <button className={c("btn")} data-primary onClick={() => void download()} disabled={busy}>Download {update.latest}</button>
        )}
      </div>
      {update && !update.error && (
        <p className={c("note")}>
          {update.updateAvailable
            ? `Version ${update.latest} is available (you have ${update.current}).${update.asset ? "" : " There's no download for this system in that release."}`
            : `You're up to date (${update.current}).`}
        </p>
      )}
      {update?.notes && update.updateAvailable && <pre className={c("raw")} style={{ whiteSpace: "pre-wrap", margin: 0 }}>{update.notes}</pre>}
      {update?.error && <div className={c("banner")} data-kind="warn">{update.error}</div>}
      {saved && (
        <div className={c("banner")}>
          Saved to <span className={c("mono")}>{saved}</span>
          <small>Close this app, unzip the download, and run the new version from there.</small>
          <button className={c("btn")} data-small style={{ marginTop: 8 }} onClick={() => void extras.reveal(saved)}>Show in Folder</button>
        </div>
      )}
      {error && <div className={c("banner")} data-kind="error" role="alert">{error}</div>}
    </>
  );
}
