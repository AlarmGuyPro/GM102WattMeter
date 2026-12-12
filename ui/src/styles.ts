// All panel CSS, scoped under one root class and written only with the Zeus
// design tokens (--bg-*, --fg-*, --line, --accent, --ok, --amber, --tx ...), so
// the panel follows the Zeus theme as a plugin. The standalone page defines
// the same tokens itself.

export const ROOT = "gm102-meter";

export const c = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).map((n) => `${ROOT}__${n}`).join(" ");

const r = `.${ROOT}`;
const e = (name: string) => `.${ROOT}__${name}`;

export const CSS = `
${r} {
  color: var(--fg-1); background: var(--bg-1); font-family: var(--font-sans);
  font-size: 12px; line-height: 1.4; height: 100%; overflow: auto;
  box-sizing: border-box; padding: 12px; container-type: inline-size;
  display: flex; flex-direction: column; gap: 12px;
}
${r} *, ${r} *::before, ${r} *::after { box-sizing: border-box; }
${r} :focus-visible { outline: 2px solid var(--accent-bright); outline-offset: 2px; }
${r} :where(button, select) { font: inherit; color: inherit; }

${e("header")} { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
${e("title")} { font-size: 13px; font-weight: 600; color: var(--fg-0); margin: 0 auto 0 0; letter-spacing: .02em; }
${e("pill")} { display: inline-flex; align-items: center; gap: 6px; padding: 2px 8px; border-radius: 999px;
  border: 1px solid var(--line); background: var(--bg-inset); color: var(--fg-2); font-size: 11px; white-space: nowrap; }
${e("dot")} { width: 7px; height: 7px; border-radius: 50%; background: var(--fg-3); }
${e("pill")}[data-state="Connected"] ${e("dot")} { background: var(--ok); }
${e("pill")}[data-state="Connected"] { color: var(--fg-1); }
${e("pill")}[data-state="Connecting"] ${e("dot")}, ${e("pill")}[data-state="Stale"] ${e("dot")} { background: var(--amber); }
${e("pill")}[data-state="Error"] ${e("dot")} { background: var(--tx); }

${e("select")} { min-height: 26px; padding: 2px 6px; border: 1px solid var(--line-strong); border-radius: var(--r-sm);
  background: var(--bg-inset); max-width: 220px; }
${e("btn")} { min-height: 26px; padding: 2px 12px; border: 1px solid var(--line-strong); border-radius: var(--r-sm);
  background: var(--bg-3); cursor: pointer; }
${e("btn")}:hover:not(:disabled) { border-color: var(--accent); color: var(--fg-0); }
${e("btn")}:disabled { opacity: .5; cursor: default; }
${e("btn")}[data-primary] { background: var(--accent); border-color: var(--accent); color: #fff; }
${e("icon-btn")} { width: 28px; padding: 0; display: inline-grid; place-items: center; }
${e("icon-btn")}[aria-pressed="true"] { border-color: var(--accent); color: var(--accent-bright); }

${e("banner")} { padding: 8px 10px; border-radius: var(--r-sm); border: 1px solid var(--line);
  border-left: 3px solid var(--amber); background: var(--bg-2); color: var(--fg-1); }
${e("banner")}[data-kind="error"] { border-left-color: var(--tx); }

${e("readouts")} { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
${e("readout")} { padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--bg-2);
  display: flex; flex-direction: column; gap: 2px; min-width: 0; }
${e("label")} { font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: var(--fg-3); }
${e("value")} { font-family: var(--font-mono); font-size: 30px; line-height: 1.1; color: var(--fg-0);
  font-variant-numeric: tabular-nums; white-space: nowrap; }
${e("unit")} { font-size: 13px; color: var(--fg-2); margin-left: 3px; }
${e("sub")} { font-family: var(--font-mono); font-size: 11px; color: var(--fg-2); white-space: nowrap; }
${e("readout")}[data-level="ok"] ${e("value")} { color: var(--ok); }
${e("readout")}[data-level="warn"] ${e("value")} { color: var(--amber); }
${e("readout")}[data-level="bad"] ${e("value")} { color: var(--tx); }
${r}[data-live="false"] ${e("value")} { color: var(--fg-3); }

${e("bars")} { display: flex; flex-direction: column; gap: 10px; padding: 12px; border: 1px solid var(--line);
  border-radius: var(--r-md); background: var(--bg-2); }
${e("bar-row")} { display: grid; grid-template-columns: 110px 1fr; gap: 10px; align-items: start; }
${e("bar-name")} { font-size: 11px; color: var(--fg-2); padding-top: 1px; }
${e("track")} { position: relative; height: 14px; border-radius: var(--r-xs); background: var(--bg-inset);
  border: 1px solid var(--line); overflow: hidden; }
${e("fill")} { position: absolute; inset: 0 auto 0 0; background: var(--accent); transition: width 80ms linear; }
${e("fill")}[data-level="ok"] { background: var(--ok); }
${e("fill")}[data-level="warn"] { background: var(--amber); }
${e("fill")}[data-level="bad"] { background: var(--tx); }
${e("peak")} { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--fg-0); opacity: .8; }
${e("ticks")} { position: relative; height: 14px; margin-top: 2px; font-family: var(--font-mono); font-size: 10px; color: var(--fg-3); }
${e("ticks")} span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
${e("ticks")} span:first-child { transform: none; }
${e("ticks")} span:last-child { transform: translateX(-100%); }

${e("footer")} { display: flex; flex-wrap: wrap; gap: 4px 16px; color: var(--fg-3); font-family: var(--font-mono); font-size: 11px; }
${e("footer")} b { color: var(--fg-2); font-weight: 500; }

${e("settings")} { padding: 12px; border: 1px solid var(--line); border-left: 3px solid var(--accent);
  border-radius: var(--r-md); background: var(--bg-2); display: grid; gap: 10px; }
${e("settings-title")} { margin: 0; font-size: 12px; font-weight: 600; color: var(--fg-0); }
${e("note")} { margin: 0; color: var(--fg-3); font-size: 11px; }
${e("field")} { display: grid; grid-template-columns: 130px 1fr; gap: 8px; align-items: center; }
${e("field")} > span { color: var(--fg-2); }
${e("seg")} { display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--line); border-radius: var(--r-sm);
  background: var(--bg-inset); flex-wrap: wrap; justify-self: start; }
${e("seg")} button { min-height: 24px; padding: 2px 10px; border: 0; border-radius: var(--r-xs); background: transparent;
  color: var(--fg-2); cursor: pointer; }
${e("seg")} button:hover:not(:disabled) { color: var(--fg-0); }
${e("seg")} button[aria-pressed="true"] { background: var(--bg-3); color: var(--fg-0); box-shadow: inset 0 -2px 0 var(--accent); }
${e("seg")} button[data-pending] { box-shadow: inset 0 -2px 0 var(--amber); }
${e("seg")} button:disabled { cursor: default; opacity: .6; }

@container (max-width: 460px) {
  ${e("readouts")} { grid-template-columns: 1fr 1fr; }
  ${e("readout")}:last-child { grid-column: span 2; }
  ${e("value")} { font-size: 24px; }
  ${e("field")} { grid-template-columns: 1fr; gap: 4px; }
}
@media (prefers-reduced-motion: reduce) { ${e("fill")} { transition: none; } }
`;
