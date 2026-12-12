// The settings drawer: the meter's own settings, appearance, and about/updates.
import { useEffect, useMemo, useState } from "react";
import type { AppExtras, AppInfo, MeterClient, MeterSettings, SettingTag, UpdateInfo } from "./client";
import { c } from "./styles";
import { COLOR_LABELS, DISPLAY_MODES, PRESETS, SWATCHES, meterColors, type ColorKey, type Prefs, type PresetId, type ThemeMode } from "./theme";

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
      <h3 className={c("section-title")}>Meter display</h3>
      {seg("MT", "Meter face", opts(["Needle", "Bars", "Digital"]))}
      {seg("PI", "Needle shows", opts(["Forward", "Reflected"]))}
      <h3 className={c("section-title")}>Scales</h3>
      {seg("SF", "Forward scale", opts(scales))}
      {seg("SR", "Reflected scale", opts(scales))}
      <div className={c("field")}><span>Scale range</span><span className={c("sub")}>{settings == null ? "—" : settings.MS === 1 ? "10 / 100 / 1000 W" : "20 / 200 / 2000 W"} (set at the meter)</span></div>
      <h3 className={c("section-title")}>Peak hold</h3>
      {seg("PT", "Reading mode", opts(["Normal", "Peak hold"]))}
      {seg("HP", "Peak hold type", opts(["Hardware", "Firmware"]))}
      {pick("HT", "Firmware hold time", Array.from({ length: 20 }, (_, i) => ({ value: (i + 1) * 100, label: `${(i + 1) * 100} ms` })), settings?.HP !== 1)}
      <h3 className={c("section-title")}>Screen saver</h3>
      {pick("SS", "Turn screen off after", Array.from({ length: 16 }, (_, i) => ({ value: i, label: i === 0 ? "Never" : `${i} s` })))}
      {seg("DE", "Wake screen on", opts(["Touch or power", "Touch only"]))}
      {error && <div className={c("banner")} data-kind="error" role="alert">{error}</div>}
    </>
  );
}

export function AppearanceTab({ prefs, onChange, dark }: { prefs: Prefs; onChange: (p: Prefs) => void; dark: boolean }) {
  const current = meterColors(prefs, true); // compare against the unadjusted colours
  const themeOpts: { id: ThemeMode; label: string }[] = [{ id: "dark", label: "Dark" }, { id: "light", label: "Light" }, { id: "system", label: "Match system" }];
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

      <h3 className={c("section-title")}>Colour theme</h3>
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

      <h3 className={c("section-title")}>Colours</h3>
      {(Object.keys(COLOR_LABELS) as ColorKey[]).map((k) => (
        <div className={c("field")} key={k}>
          <span>{COLOR_LABELS[k]}</span>
          <div className={c("swatches")}>
            {SWATCHES[k].map((hex) => (
              <button key={hex} className={c("swatch")} style={{ background: hex }} aria-label={`${COLOR_LABELS[k]} ${hex}`}
                      aria-pressed={current[k].toLowerCase() === hex} onClick={() => setColor(k, hex)} />
            ))}
            <label className={c("custom")} title="Pick any colour" style={SWATCHES[k].includes(current[k].toLowerCase()) ? undefined : { borderStyle: "solid", background: current[k] }}>
              <span aria-hidden>+</span>
              <input type="color" aria-label={`Custom ${COLOR_LABELS[k]} colour`} value={current[k]} onChange={(e) => setColor(k, e.target.value)} />
            </label>
          </div>
        </div>
      ))}
      {Object.keys(prefs.colors).length > 0 && (
        <button className={c("link-btn")} onClick={() => onChange({ ...prefs, colors: {} })}>Reset to {PRESETS[prefs.preset].name} colours</button>
      )}
      {!dark && <p className={c("note")}>In light mode, very pale colours are shown a little darker so they stay readable.</p>}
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
        <dt>Settings folder</dt><dd>{info?.settingsFolder ?? "…"}</dd>
      </dl>
      <h3 className={c("section-title")}>Updates</h3>
      <div className={c("toolbar")}>
        <button className={c("btn")} onClick={() => void check()} disabled={busy}>{busy && !update ? "Checking…" : "Check for updates"}</button>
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
          <button className={c("btn")} data-small style={{ marginTop: 8 }} onClick={() => void extras.reveal(saved)}>Show in folder</button>
        </div>
      )}
      {error && <div className={c("banner")} data-kind="error" role="alert">{error}</div>}
    </>
  );
}
