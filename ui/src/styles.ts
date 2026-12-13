// All panel CSS, scoped under one root class. Base colors come from the Zeus
// design tokens (--bg-*, --fg-*, --line ...), so inside Zeus the panel follows
// the host theme; the standalone app sets the same tokens itself (theme.ts).
// Meter colors are --gm-* variables set from the user's preferences.

export const ROOT = "gm102-meter";

export const c = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).map((n) => `${ROOT}__${n}`).join(" ");

const r = `.${ROOT}`;
const e = (name: string) => `.${ROOT}__${name}`;

export const CSS = `
${r} {
  position: relative; color: var(--fg-1); background: var(--bg-1);
  font-family: Inter, var(--font-sans, system-ui), sans-serif; font-size: 13px; line-height: 1.4;
  height: 100%; overflow: hidden; box-sizing: border-box; container-type: inline-size;
  display: flex; flex-direction: column;
}
${r} *, ${r} *::before, ${r} *::after { box-sizing: border-box; }
${r} :focus-visible { outline: 2px solid var(--accent-bright); outline-offset: 2px; }
${r} :where(button, select, input) { font: inherit; color: inherit; }
${e("mono")} { font-family: "JetBrains Mono", var(--font-mono, ui-monospace), monospace; font-variant-numeric: tabular-nums; }
${e("serif")} { font-family: "Old Standard TT", Georgia, serif; }
${e("scroll")} { flex: 1; min-height: 0; overflow: auto; padding: 14px 18px 18px; display: flex; flex-direction: column; gap: 14px; }

/* Screen-reader-only text; a focused control inside becomes visible so keyboard users can see it. */
${e("sr-only")} { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
${e("read-btn")}:focus-visible { position: static; width: auto; height: auto; margin: 0; padding: 6px 12px; clip-path: none; align-self: flex-start;
  border-radius: 8px; border: 1px solid var(--line-strong); background: var(--bg-2); color: var(--fg-0); }
${r} kbd { font-family: "JetBrains Mono", monospace; font-size: 11px; padding: 1px 5px; border-radius: 4px; border: 1px solid var(--line-strong); background: var(--bg-inset); color: var(--fg-0); }
${r} input[type="range"] { accent-color: var(--gm-fwd); flex: 0 1 180px; min-width: 100px; }
${r} input[type="checkbox"] { accent-color: var(--gm-fwd); width: 16px; height: 16px; }

/* Text size: the header, connect bar, banners, debug page and settings follow the user's scale. The meters fit the window instead. */
${e("header")}, ${e("zoomed")}, ${e("debug")}, ${e("drawer")} { zoom: var(--gm-zoom, 1); }

/* Fit: a view laid out at a design width, scaled to the space available */
${e("fit")} { flex: 1 1 0; min-height: 0; min-width: 0; display: grid; place-items: center; overflow: hidden; }
${e("stage")} { transform-origin: 0 0; container-type: inline-size; }

/* Compact window: less chrome */
${r}[data-layout="compact"] ${e("title")}, ${r}[data-layout="compact"] ${e("tabs")}:not([role="tablist"]), ${r}[data-layout="compact"] ${e("theme-btn")} { display: none; }
${r}[data-layout="compact"] ${e("header")} { padding: 6px 10px 0; gap: 6px; }
${r}[data-layout="compact"] ${e("scroll")} { padding: 8px 10px 10px; gap: 8px; }
${r}[data-layout="compact"] ${e("icon-btn")} { width: 28px; height: 28px; border-radius: 7px; }
/* Strip: the reading only. The buttons appear when the pointer or keyboard focus is in the window. */
${r}[data-layout="strip"] ${e("header")} { position: absolute; top: 4px; right: 4px; z-index: 3; padding: 3px; gap: 4px; border-radius: 9px;
  background: var(--bg-2); border: 1px solid var(--line); opacity: 0; transition: opacity 120ms; zoom: 1; }
${r}[data-layout="strip"]:hover ${e("header")}, ${r}[data-layout="strip"] ${e("header")}:focus-within { opacity: 1; }
${r}[data-layout="strip"] ${e("title")}, ${r}[data-layout="strip"] ${e("pill")}, ${r}[data-layout="strip"] ${e("tabs")}, ${r}[data-layout="strip"] ${e("spacer")},
${r}[data-layout="strip"] ${e("theme-btn")}, ${r}[data-layout="strip"] ${e("disconnect")} { display: none; }
${r}[data-layout="strip"] ${e("icon-btn")} { width: 24px; height: 24px; border-radius: 6px; }
${r}[data-layout="strip"] ${e("scroll")} { padding: 4px; gap: 4px; }
${e("strip")} { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
${e("strip-cell")} { display: flex; flex-direction: column; gap: 2px; padding: 8px 12px 10px; border-radius: 12px; background: var(--bg-2); border: 1px solid var(--line); min-width: 0; }
${e("strip-value")} { font-size: 40px; font-weight: 500; line-height: 1.05; color: var(--fg-0); white-space: nowrap; }
${e("strip-value")} ${e("unit")} { font-size: 15px; }
${e("strip-bar")} { display: block; height: 6px; border-radius: 3px; background: var(--gm-track); overflow: hidden; margin-top: 4px; }
${e("strip-bar")} span { display: block; height: 100%; border-radius: 3px; transition: width 80ms linear; }
${r}[data-live="false"] ${e("strip-value")} { opacity: .45; }

/* SWR alarm */
${e("alarm-frame")} { position: absolute; inset: 0; z-index: 4; pointer-events: none; border-radius: inherit;
  --gm-alarm: var(--gm-alarm-warn, var(--gm-warn)); box-shadow: inset 0 0 0 5px var(--gm-alarm), inset 0 0 46px 6px var(--gm-alarm);
  animation: gm102-pulse 1.3s ease-in-out infinite; }
${e("alarm-frame")}[data-level="bad"] { --gm-alarm: var(--gm-alarm-bad, var(--gm-bad)); animation-duration: .65s; }
@keyframes gm102-pulse { 0%, 100% { opacity: .2; } 50% { opacity: 1; } }
${e("alarm-chip")} { position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); z-index: 4; pointer-events: none;
  padding: 4px 14px; border-radius: 999px; font-size: 13px; font-weight: 700; letter-spacing: .03em; white-space: nowrap;
  background: var(--gm-alarm-warn, var(--gm-warn)); color: #1a1200; box-shadow: 0 4px 14px rgba(0,0,0,.35); }
${r}[data-layout="strip"] ${e("alarm-chip")} { display: none; }
${e("alarm-chip")}[data-level="bad"] { background: var(--gm-alarm-bad, var(--gm-bad)); color: #1a0505; }

/* Header */
${e("header")} { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 12px 18px 0; }
${e("title")} { margin: 0; font-size: 15px; font-weight: 700; color: var(--fg-0); }
${e("pill")} { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px;
  background: var(--bg-inset); border: 1px solid var(--line); color: var(--fg-2); font-size: 12px; font-weight: 600; white-space: nowrap;
  flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
${e("dot")} { width: 7px; height: 7px; border-radius: 50%; background: var(--fg-3); }
${e("pill")}[data-state="Connected"] { background: var(--gm-ok-bg, var(--bg-inset)); color: var(--gm-ok-fg, var(--fg-1)); border-color: transparent; }
${e("pill")}[data-state="Connected"] ${e("dot")} { background: var(--gm-good); }
${e("pill")}[data-state="Connecting"] ${e("dot")}, ${e("pill")}[data-state="Stale"] ${e("dot")} { background: var(--gm-warn); }
${e("pill")}[data-state="Error"] ${e("dot")} { background: var(--gm-bad); }
${e("spacer")} { flex: 1; }
${e("tabs")} { display: inline-flex; gap: 2px; padding: 3px; border-radius: 10px; background: var(--bg-inset); border: 1px solid var(--line); flex-wrap: wrap; }
${e("tab")} { border: 0; background: transparent; color: var(--fg-2); padding: 5px 12px; border-radius: 7px; cursor: pointer; font-size: 13px; }
${e("tab")}:hover { color: var(--fg-0); }
${e("tab")}[aria-pressed="true"], ${e("tab")}[aria-selected="true"] { background: var(--bg-3); color: var(--fg-0); font-weight: 600; box-shadow: inset 0 -2px 0 var(--gm-fwd); }
${e("icon-btn")} { width: 34px; height: 34px; display: inline-grid; place-items: center; border-radius: 9px;
  border: 1px solid var(--line); background: var(--bg-2); color: var(--fg-1); cursor: pointer; }
${e("icon-btn")}:hover { border-color: var(--line-strong); color: var(--fg-0); }
${e("icon-btn")}[aria-pressed="true"] { border-color: var(--gm-fwd); color: var(--gm-fwd); }

${e("back-btn")} { display: inline-flex; align-items: center; gap: 6px; }

/* Controls */
${e("btn")} { min-height: 32px; padding: 4px 14px; border-radius: 8px; border: 1px solid var(--line-strong);
  background: var(--bg-2); color: var(--fg-1); cursor: pointer; font-weight: 500; white-space: nowrap; }
${e("btn")}:hover:not(:disabled) { border-color: var(--gm-fwd); color: var(--fg-0); }
${e("btn")}:disabled { opacity: .5; cursor: default; }
${e("btn")}[data-primary] { background: var(--accent); border-color: var(--accent); color: #fff; }
${e("btn")}[data-small] { min-height: 26px; padding: 2px 10px; font-size: 12px; }
${e("select")}, ${e("input")} { min-height: 32px; padding: 4px 8px; border-radius: 8px; border: 1px solid var(--line-strong);
  background: var(--bg-inset); color: var(--fg-1); min-width: 0; }
${e("select")} { appearance: none; -webkit-appearance: none; padding-right: 28px; cursor: pointer;
  background-image: linear-gradient(45deg, transparent 50%, var(--fg-2) 50%), linear-gradient(135deg, var(--fg-2) 50%, transparent 50%);
  background-position: calc(100% - 15px) 50%, calc(100% - 10px) 50%; background-size: 5px 5px; background-repeat: no-repeat; }
${e("select")} option { background: var(--bg-2); color: var(--fg-0); }
${e("connect")} { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 12px;
  background: var(--bg-2); border: 1px solid var(--line); }
${e("connect")} ${e("select")} { flex: 1 1 260px; max-width: 420px; }
${e("banner")} { padding: 9px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--bg-2); color: var(--fg-1); }
${e("banner")}[data-kind="error"] { border-color: var(--gm-bad); }
${e("banner")}[data-kind="warn"] { border-color: var(--gm-warn); }
${e("banner")} small { display: block; color: var(--fg-2); margin-top: 2px; }

/* Shared cards */
${e("card")} { background: var(--bg-2); border: 1px solid var(--line); border-radius: 16px; padding: 14px 16px; min-width: 0; }
${e("card-head")} { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; width: 100%; }
${e("label")} { font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--fg-2); }
${e("sub")} { font-size: 12px; color: var(--fg-2); }
${e("unit")} { font-size: .4em; color: var(--fg-2); }
${e("needle")} { transition: all 90ms linear; }
${r}[data-live="false"] ${e("needle")} { opacity: .35; }

/* Meters */
${e("meters")} { display: grid; grid-template-columns: minmax(260px, 5fr) minmax(0, 7fr); gap: 14px; }
${e("gauge-card")} { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 12px 14px 8px; }
${e("gauge-svg")} { width: 100%; height: auto; display: block; }
${e("meters-side")} { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
${e("meters-pair")} { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
${e("stats")} { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
${e("stat-label")} { font-size: 12px; color: var(--fg-2); }
${e("stat-value")} { font-size: 22px; color: var(--fg-0); margin-top: 2px; }
${e("stat-value")} ${e("unit")} { font-size: 12px; }
${e("stat-text")} { font-size: 14px; font-weight: 600; color: var(--fg-0); margin-top: 6px; }

/* Bars */
${e("bars-view")} { display: flex; flex-direction: column; gap: 14px; }
${e("bar-card")} { display: grid; grid-template-columns: 170px minmax(0, 1fr); gap: 20px; align-items: center; padding: 16px 20px; }
${e("bar-value")} { font-size: 44px; font-weight: 500; line-height: 1.05; color: var(--fg-0); }
${e("bar-value")} ${e("unit")} { font-size: 16px; }
${e("segs")} { display: flex; gap: 3px; height: 34px; }
${e("segs")} span { flex: 1; border-radius: 3px; transition: background 80ms linear, opacity 80ms linear; }
${e("ticks")} { position: relative; height: 16px; margin-top: 6px; font-family: "JetBrains Mono", monospace; font-size: 11px; color: var(--fg-2); }
${e("ticks")} span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
${e("ticks")} span:first-child { transform: none; }
${e("ticks")} span:last-child { transform: translateX(-100%); }

/* Antique */
${e("antique")} { border-radius: 16px; padding: 22px 16px 18px; display: flex; flex-direction: column; gap: 18px; align-items: center;
  background-color: var(--gm-wood);
  background-image: repeating-linear-gradient(92deg, rgba(0,0,0,.07) 0 3px, transparent 3px 11px), repeating-linear-gradient(88deg, rgba(255,255,255,.04) 0 2px, transparent 2px 17px); }
${e("antique-row")} { display: flex; flex-wrap: wrap; justify-content: center; gap: 24px; width: 100%; }
${e("antique-meter")} { margin: 0; display: flex; flex-direction: column; align-items: center; gap: 12px; flex: 0 1 386px; min-width: 260px; }
${e("bezel")} { width: 100%; padding: 12px; border-radius: 18px; background: var(--gm-brass); border: 3px solid var(--gm-brass-dark);
  box-shadow: inset 0 0 0 2px var(--gm-brass-light), 0 10px 24px rgba(0,0,0,.35); }
${e("face")} { border-radius: 10px; overflow: hidden; background: var(--gm-face); box-shadow: var(--gm-face-glow); }
${e("face")} svg { display: block; width: 100%; height: auto; }
${e("plaque")} { padding: 6px 18px; border-radius: 4px; background: var(--gm-brass); border: 1px solid var(--gm-brass-dark);
  color: #2b1a0c; font-family: "Old Standard TT", Georgia, serif; font-size: 15px; letter-spacing: .12em; }
${e("engraving")} { margin: 0; text-align: center; font-family: "Old Standard TT", Georgia, serif; font-style: italic; font-size: 15px; color: var(--gm-engrave); }

/* Nixie */
${e("nixie")} { border-radius: 18px; background: var(--gm-panel); border: 1px solid var(--line); padding: 24px 18px; display: flex; flex-direction: column; gap: 24px; align-items: center; }
${e("nixie-row")} { display: flex; flex-wrap: wrap; gap: 24px; justify-content: center; align-items: flex-end; }
${e("nixie-group")} { display: flex; flex-direction: column; gap: 10px; align-items: center; }
${e("nixie-label")} { font-size: 12px; letter-spacing: .18em; color: var(--fg-2); }
${e("plinth")} { display: flex; gap: 6px; align-items: flex-end; padding: 12px 14px; border-radius: 14px; background: var(--gm-plinth); border: 1px solid var(--line); }
${e("tube")} { position: relative; width: 60px; height: 104px; border-radius: 30px 30px 8px 8px; background: #16110d; border: 1px solid #3a322a;
  box-shadow: inset 0 0 18px rgba(0,0,0,.6), inset 6px 0 10px rgba(255,255,255,.06); display: grid; place-items: center; overflow: hidden; }
${e("tube-ghost")}, ${e("tube-digit")} { grid-area: 1 / 1; font-family: "Nixie One", serif; font-size: 72px; line-height: 1; }
${e("tube-ghost")} { color: rgba(255,140,60,.08); }
${e("tube-digit")} { position: relative; color: #ff8a3d; text-shadow: 0 0 6px #ff8a3d, 0 0 18px rgba(255,110,30,.55), 0 0 34px rgba(255,110,30,.45); }
${e("tube-mesh")} { position: absolute; left: 8px; right: 8px; top: 18px; bottom: 10px;
  background-image: repeating-linear-gradient(0deg, rgba(120,100,80,.18) 0 1px, transparent 1px 7px), repeating-linear-gradient(90deg, rgba(120,100,80,.18) 0 1px, transparent 1px 7px); }
${e("tube-dot")} { width: 14px; height: 104px; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 14px; }
${e("tube-dot")} span { width: 8px; height: 8px; border-radius: 50%; background: #ff8a3d; box-shadow: 0 0 8px #ff8a3d, 0 0 18px rgba(255,110,30,.55); }
${e("nixie-unit")} { font-family: "Nixie One", serif; font-size: 22px; color: var(--fg-2); margin-left: 4px; padding-bottom: 6px; }
${e("neon-track")} { width: 100%; height: 12px; border-radius: 6px; background: #16110d; border: 1px solid #3a322a; position: relative; overflow: hidden; }
${e("neon-track")} span { position: absolute; left: 3px; top: 3px; bottom: 3px; border-radius: 3px; min-width: 0; transition: width 80ms linear; }
${e("nixie-stats")} { display: flex; flex-direction: column; gap: 8px; color: var(--fg-2); padding-bottom: 6px; }
${e("nixie-stats")} b { color: var(--fg-0); font-weight: 600; }

/* Drawer */
${e("scrim")} { position: absolute; inset: 0; background: rgba(0,0,0,.35); z-index: 5; border: 0; padding: 0; cursor: default; }
${e("drawer")} { position: absolute; top: 0; right: 0; bottom: 0; width: min(440px, 100%); z-index: 6; background: var(--bg-2);
  border-left: 1px solid var(--line); box-shadow: -12px 0 32px rgba(0,0,0,.3); display: flex; flex-direction: column; }
${e("drawer-head")} { display: flex; align-items: center; gap: 10px; padding: 14px 16px 10px; }
${e("drawer-head")} h2 { margin: 0; font-size: 16px; font-weight: 700; color: var(--fg-0); flex: 1; }
${e("drawer-tabs")} { padding: 0 16px 6px; }
${e("drawer-body")} { flex: 1; overflow: auto; padding: 4px 16px 20px; display: flex; flex-direction: column; gap: 12px; }
${e("section-title")} { margin: 8px 0 0; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: var(--fg-2); font-weight: 600; }
${e("field")} { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
${e("field")} > span:first-child { color: var(--fg-1); }
${e("seg")} { display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--line); border-radius: 9px; background: var(--bg-inset); flex-wrap: wrap; }
${e("seg")} button { min-height: 28px; padding: 3px 10px; border: 0; border-radius: 7px; background: transparent; color: var(--fg-2); cursor: pointer; }
${e("seg")} button:hover:not(:disabled) { color: var(--fg-0); }
${e("seg")} button[aria-pressed="true"] { background: var(--bg-3); color: var(--fg-0); font-weight: 600; box-shadow: inset 0 -2px 0 var(--gm-fwd); }
${e("seg")} button[data-pending] { box-shadow: inset 0 -2px 0 var(--gm-warn); }
${e("seg")} button:disabled { cursor: default; opacity: .55; }
${e("note")} { margin: 0; color: var(--fg-2); font-size: 12px; line-height: 1.5; }
${e("presets")} { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
${e("preset")} { border: 2px solid transparent; border-radius: 12px; padding: 8px; background: var(--bg-inset); cursor: pointer;
  display: flex; flex-direction: column; gap: 6px; text-align: left; color: var(--fg-1); font-size: 12px; font-weight: 600; }
${e("preset")}[aria-pressed="true"] { border-color: var(--gm-fwd); }
${e("preset-strip")} { display: flex; height: 20px; border-radius: 6px; overflow: hidden; }
${e("preset-strip")} span { flex: 1; }
${e("preset-strip")} span:first-child { flex: 2; }
${e("swatches")} { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
${e("swatch")} { width: 26px; height: 26px; border-radius: 50%; border: 0; cursor: pointer; box-shadow: inset 0 0 0 1px rgba(0,0,0,.2); }
${e("swatch")}[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--bg-2), 0 0 0 4px var(--fg-0); }
${e("custom")} { position: relative; width: 26px; height: 26px; border-radius: 50%; border: 1px dashed var(--line-strong); overflow: hidden; display: grid; place-items: center; color: var(--fg-2); }
${e("custom")} input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; height: 100%; border: 0; padding: 0; }
${e("link-btn")} { border: 0; background: transparent; color: var(--fg-2); text-decoration: underline; cursor: pointer; padding: 0; align-self: flex-start; }

/* Debug */
${e("debug")} { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; }
${e("debug")} ${e("card")} { display: flex; flex-direction: column; gap: 10px; }
${e("debug")} h2 { margin: 0; font-size: 14px; font-weight: 700; color: var(--fg-0); }
${e("kv")} { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 14px; margin: 0; font-size: 12px; }
${e("kv")} dt { color: var(--fg-2); }
${e("kv")} dd { margin: 0; overflow-wrap: anywhere; color: var(--fg-0); }
${e("table-wrap")} { overflow-x: auto; }
${e("table")} { width: 100%; border-collapse: collapse; font-size: 12px; }
${e("table")} th, ${e("table")} td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); white-space: nowrap; }
${e("table")} th { color: var(--fg-2); font-weight: 600; }
${e("tag")} { display: inline-block; padding: 1px 7px; border-radius: 999px; font-size: 11px; font-weight: 600; background: var(--gm-ok-bg, var(--bg-3)); color: var(--gm-ok-fg, var(--fg-0)); }
${e("wide")} { grid-column: 1 / -1; }
${e("toolbar")} { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
${e("log")} { height: 300px; overflow: auto; margin: 0; padding: 8px 10px; border-radius: 10px; background: var(--bg-inset); border: 1px solid var(--line);
  font-family: "JetBrains Mono", monospace; font-size: 12px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
${e("log")} [data-kind="Rx"] { color: var(--fg-1); }
${e("log")} [data-kind="Tx"] { color: var(--gm-fwd); }
${e("log")} [data-kind="Info"] { color: var(--fg-2); }
${e("log")} [data-kind="Error"] { color: var(--gm-bad); }
${e("log")} time { color: var(--fg-3); margin-right: 8px; }
${e("raw")} { font-family: "JetBrains Mono", monospace; font-size: 12px; padding: 6px 8px; border-radius: 8px; background: var(--bg-inset); border: 1px solid var(--line); overflow-wrap: anywhere; }
${e("check")} { display: inline-flex; align-items: center; gap: 6px; color: var(--fg-1); cursor: pointer; }

@container (max-width: 760px) {
  ${e("meters")} { grid-template-columns: 1fr; }
  ${e("debug")} { grid-template-columns: 1fr; }
  ${e("bar-card")} { grid-template-columns: 1fr; gap: 10px; }
}
@container (max-width: 1000px) {
  /* The theme switch is also in Settings; drop it from the header before the header has to wrap. */
  ${e("theme-btn")} { display: none; }
}
@container (max-width: 250px) {
  ${e("strip")} { grid-template-columns: 1fr; }
}
@container (max-width: 480px) {
  ${e("meters-pair")} { grid-template-columns: 1fr; }
  ${e("stats")} { grid-template-columns: 1fr 1fr; }
  ${e("presets")} { grid-template-columns: 1fr 1fr; }
  ${e("tube")} { width: 44px; height: 78px; }
  ${e("tube-ghost")}, ${e("tube-digit")} { font-size: 54px; }
  ${e("tube-dot")} { height: 78px; }
}
@media (prefers-reduced-motion: reduce) {
  ${e("needle")}, ${e("segs")} span, ${e("neon-track")} span, ${e("strip-bar")} span { transition: none; }
  /* No pulsing: the alarm frame stays solid. */
  ${e("alarm-frame")} { animation: none; opacity: 1; }
}
`;
