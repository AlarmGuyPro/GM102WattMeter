// The Debug page: connection details, ports, the raw traffic log, manual sends and diagnostics.
import { Fragment, memo, useEffect, useRef, useState } from "react";
import type { AppExtras, MeterStatus, PortInfo, TrafficEntry } from "./client";
import { c } from "./styles";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** Lines kept on screen. The app keeps 5000 and the diagnostics zip has them all. */
const MAX_LINES = 1000;

const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour12: false }) + "." + iso.slice(20, 23);

/** One log line. Memoized: a line never changes, so only new lines are rendered on each poll. */
const LogLine = memo(function LogLine({ entry, hex }: { entry: TrafficEntry; hex: boolean }) {
  return (
    <div data-kind={entry.kind}>
      <time>{fmtTime(entry.at)}</time>{entry.kind.toUpperCase().padEnd(5, " ")} {hex && entry.hex ? entry.hex.replace(/(..)/g, "$1 ").trim() : entry.text}
    </div>
  );
});

export function DebugPage({ extras, status, ports, onRescan, connected }: {
  extras: AppExtras; status: MeterStatus | null; ports: PortInfo[]; onRescan: () => void; connected: boolean;
}) {
  const [entries, setEntries] = useState<TrafficEntry[]>([]);
  const [paused, setPaused] = useState(false);
  const [recordRx, setRecordRx] = useState(true);
  const [showHex, setShowHex] = useState(false);
  const [hideRx, setHideRx] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [sendText, setSendText] = useState("");
  const [ending, setEnding] = useState<"" | "CR" | "LF" | "CRLF">("");
  const [msg, setMsg] = useState<{ kind: "info" | "error"; text: string; path?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const lastSeq = useRef(0);
  const logRef = useRef<HTMLPreElement>(null);

  // Poll the traffic log twice a second while the page is open and not paused.
  // Only one request runs at a time, and a line is only ever added once: if two
  // polls overlapped they would both fetch the same lines, and the list (and
  // the page's memory) would then grow without limit.
  useEffect(() => {
    if (paused) return;
    let alive = true;
    let inFlight = false;
    const tick = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const page = await extras.trafficSince(lastSeq.current);
        if (!alive) return;
        setRecordRx(page.recordingRx);
        const fresh = page.entries.filter((e) => e.seq > lastSeq.current);
        if (fresh.length) {
          lastSeq.current = fresh[fresh.length - 1].seq;
          setEntries((old) => {
            const newest = old.length ? old[old.length - 1].seq : 0;
            return [...old, ...fresh.filter((e) => e.seq > newest)].slice(-MAX_LINES);
          });
        }
      } catch { /* backend busy; try again next tick */ }
      finally { inFlight = false; }
    };
    void tick();
    const id = setInterval(tick, 500);
    return () => { alive = false; clearInterval(id); };
  }, [extras, paused]);

  useEffect(() => {
    if (autoScroll && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [entries, autoScroll, hideRx, showHex]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setMsg(null);
    try { await action(); } catch (e) { setMsg({ kind: "error", text: errText(e) }); } finally { setBusy(false); }
  }

  const shown = hideRx ? entries.filter((e) => e.kind !== "Rx") : entries;

  return (
    <div className={c("debug")}>
      <section className={c("card")}>
        <h2>Connection</h2>
        <dl className={c("kv")}>
          <dt>State</dt><dd>{status?.state ?? "—"}{status?.error ? ` · ${status.error}` : ""}</dd>
          <dt>Port</dt><dd>{status?.port ?? "—"}</dd>
          <dt>Frames Received</dt><dd>{status?.frames ?? 0}</dd>
          <dt>Last Frame At</dt><dd>{status?.lastFrameAt ? new Date(status.lastFrameAt).toLocaleTimeString() : "—"}</dd>
          <dt>Bytes Skipped</dt><dd>{status?.discardedBytes ?? 0} <span className={c("sub")}>(not part of a status string)</span></dd>
        </dl>
        <div>
          <div className={c("sub")} style={{ marginBottom: 4 }}>Last Status String</div>
          <div className={c("raw")}>{status?.lastRawFrame ?? "—"}</div>
        </div>
        {status?.settings && (
          <dl className={c("kv")}>
            {Object.entries(status.settings).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}
          </dl>
        )}
      </section>

      <section className={c("card")}>
        <h2>Send a Command</h2>
        <p className={c("note")}>Sends exactly what you type, for testing the protocol. For example <span className={c("mono")}>MT1</span> switches the meter face to bar graphs.</p>
        <form className={c("toolbar")} onSubmit={(e) => { e.preventDefault(); void run(async () => { await extras.sendRaw(sendText, ending); setMsg({ kind: "info", text: `Sent ${sendText}${ending ? ` + ${ending}` : ""}` }); }); }}>
          <input className={c("input", "mono")} style={{ flex: "1 1 120px" }} value={sendText} maxLength={64} aria-label="Command text"
                 placeholder="MT1" onChange={(e) => setSendText(e.target.value)} />
          <select className={c("select")} aria-label="Line ending" value={ending} onChange={(e) => setEnding(e.target.value as typeof ending)}>
            <option value="">No Line Ending</option><option value="CR">CR</option><option value="LF">LF</option><option value="CRLF">CR LF</option>
          </select>
          <button className={c("btn")} type="submit" disabled={!connected || busy || !sendText}>Send</button>
        </form>
        <h2 style={{ marginTop: 6 }}>Diagnostics</h2>
        <p className={c("note")}>Saves a zip with the traffic log, app log, ports, settings and system details to your Downloads folder, for sending with a problem report.</p>
        <div className={c("toolbar")}>
          <button className={c("btn")} disabled={busy} onClick={() => void run(async () => {
            const path = await extras.saveDiagnostics();
            setMsg({ kind: "info", text: "Saved diagnostics to", path });
          })}>Save Diagnostics Zip</button>
          <a className={c("btn")} href="/api/diagnostics" download style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Download in Browser</a>
        </div>
        {msg && (
          <div className={c("banner")} data-kind={msg.kind === "error" ? "error" : undefined} role={msg.kind === "error" ? "alert" : "status"}>
            {msg.text} {msg.path && <span className={c("mono")}>{msg.path}</span>}
            {msg.path && <div><button className={c("btn")} data-small style={{ marginTop: 8 }} onClick={() => void extras.reveal(msg.path!)}>Show in Folder</button></div>}
          </div>
        )}
      </section>

      <section className={c("card", "wide")}>
        <div className={c("toolbar")}>
          <h2 style={{ marginRight: "auto" }}>Serial Ports</h2>
          <button className={c("btn")} data-small onClick={onRescan}>Rescan</button>
        </div>
        <div className={c("table-wrap")}>
          <table className={c("table")}>
            <thead><tr><th>Port</th><th>Device</th><th>Maker</th><th>USB ID</th><th>Serial</th><th /></tr></thead>
            <tbody>
              {ports.map((p) => (
                <tr key={p.name}>
                  <td className={c("mono")}>{p.name}</td>
                  <td>{p.description ?? "—"}</td>
                  <td>{p.manufacturer ?? "—"}</td>
                  <td className={c("mono")}>{p.vid ? `${p.vid}:${p.pid}` : "—"}</td>
                  <td className={c("mono")}>{p.serialNumber ?? "—"}</td>
                  <td>{p.likelyMeter && <span className={c("tag")}>Looks like a GM-102</span>}{status?.port === p.name && status.state !== "Disconnected" && <span className={c("tag")}>In use</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={c("note")}>The GM-102 shows up as a USB Serial Device with USB ID 239A:8113 (or 303A:1001 on some boards). The simulators are built into the app.</p>
      </section>

      <section className={c("card", "wide")}>
        <div className={c("toolbar")}>
          <h2 style={{ marginRight: "auto" }}>Traffic Log</h2>
          <label className={c("check")}><input type="checkbox" checked={recordRx} onChange={(e) => { setRecordRx(e.target.checked); void extras.setRecordRx(e.target.checked); }} />Record Received Data</label>
          <label className={c("check")}><input type="checkbox" checked={hideRx} onChange={(e) => setHideRx(e.target.checked)} />Hide Received</label>
          <label className={c("check")}><input type="checkbox" checked={showHex} onChange={(e) => setShowHex(e.target.checked)} />Hex</label>
          <label className={c("check")}><input type="checkbox" checked={autoScroll} onChange={(e) => setAutoScroll(e.target.checked)} />Follow</label>
          <button className={c("btn")} data-small onClick={() => setPaused((p) => !p)}>{paused ? "Resume" : "Pause"}</button>
          <button className={c("btn")} data-small onClick={() => void navigator.clipboard?.writeText(shown.map((e) => `${e.at} ${e.kind} ${e.text}`).join("\n"))}>Copy</button>
          <button className={c("btn")} data-small onClick={() => void run(async () => { await extras.clearTraffic(); setEntries([]); })}>Clear</button>
        </div>
        <pre className={c("log")} ref={logRef} aria-label="Traffic log" tabIndex={0}>
          {shown.length === 0 ? <span data-kind="Info">Nothing yet. Connect to a port to see traffic.</span> : shown.map((e) => <LogLine key={e.seq} entry={e} hex={showHex} />)}
        </pre>
        <p className={c("note")}>RX is from the meter, TX is what the app sent. Shows the last 1000 lines; the diagnostics zip has the last 20,000 (about 10 minutes) and keeps connection events and sent commands for longer.</p>
      </section>
    </div>
  );
}
