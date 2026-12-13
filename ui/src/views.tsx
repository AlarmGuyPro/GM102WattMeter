// The four display modes. Each takes the same live reading and draws it its own way.
import { useLayoutEffect, useRef, useState } from "react";
import type { MeterStatus } from "./client";
import { SWR_TICKS, arc, clamp01, fmtSwr, fmtWatts, levelColor, powerTicks, pt, swrLevel, swrPos } from "./geometry";
import { c } from "./styles";

export interface ViewProps {
  status: MeterStatus | null;
}

function useReading(status: MeterStatus | null) {
  const r = status?.reading ?? null;
  const fFull = r?.forwardFullScale ?? 200;
  const rFull = r?.reflectedFullScale ?? 20;
  return {
    r,
    fFull,
    rFull,
    fwdFrac: clamp01((r?.forward ?? 0) / fFull),
    refFrac: clamp01((r?.reflected ?? 0) / rFull),
    peakFrac: r?.peakForward != null ? clamp01(r.peakForward / fFull) : null,
    swrFrac: r?.swr == null ? 0 : swrPos(r.swr),
    level: swrLevel(r?.swr),
    peakHold: status?.settings?.PT === 1,
  };
}

/* ───────────────────────── Meters: modern round gauges ───────────────────────── */

function RoundGauge({ size, frac, ticks, value, unit, color, label, sub, peak }: {
  size: number; frac: number; ticks: { at: number; label: string }[]; value: string; unit: string;
  color: string; label: string; sub: string; peak?: number | null;
}) {
  const cx = size / 2, cy = size / 2 + 6, r = size / 2 - 26;
  const a = (f: number) => 210 - 240 * f;
  const big = size >= 300 ? 44 : 26;
  const [nx, ny] = pt(cx, cy, r - 14, a(frac));
  return (
    <section className={c("card", "gauge-card")} aria-label={label}>
      <div className={c("card-head")}><span className={c("label")}>{label}</span><span className={c("sub")}>{sub}</span></div>
      <svg viewBox={`0 0 ${size} ${size - 10}`} className={c("gauge-svg")} role="img" aria-label={`${label} ${value} ${unit}`}>
        <path d={arc(cx, cy, r, 210, -30)} fill="none" stroke="var(--gm-track)" strokeWidth={12} strokeLinecap="round" />
        {frac > 0.002 && <path d={arc(cx, cy, r, 210, a(frac))} fill="none" stroke={color} strokeWidth={12} strokeLinecap="round" />}
        {Array.from({ length: 21 }, (_, i) => {
          const major = i % 5 === 0;
          const [x0, y0] = pt(cx, cy, r - 12, a(i / 20));
          const [x1, y1] = pt(cx, cy, r - (major ? 22 : 17), a(i / 20));
          return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--fg-2)" strokeWidth={major ? 1.6 : 1} opacity={major ? 1 : 0.55} />;
        })}
        {ticks.map((t) => {
          const [x, y] = pt(cx, cy, r - 36, a(t.at));
          return <text key={t.label} x={x} y={y + 4} textAnchor="middle" className={c("mono")} fontSize={size < 260 ? 11 : 12} fill="var(--fg-2)">{t.label}</text>;
        })}
        {peak != null && peak > 0 && (() => {
          const [x0, y0] = pt(cx, cy, r + 8, a(peak)); const [x1, y1] = pt(cx, cy, r - 8, a(peak));
          return <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--fg-0)" strokeWidth={3} strokeLinecap="round" />;
        })()}
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="var(--fg-0)" strokeWidth={3} strokeLinecap="round" className={c("needle")} />
        <circle cx={cx} cy={cy} r={8} fill="var(--bg-2)" stroke="var(--fg-0)" strokeWidth={3} />
        <text x={cx} y={cy + r * (size >= 300 ? 0.62 : 0.78)} textAnchor="middle" className={c("mono")} fontSize={big} fontWeight={500} fill="var(--fg-0)">
          {value}<tspan fontSize={Math.round(big * 0.4)} fill="var(--fg-2)"> {unit}</tspan>
        </text>
      </svg>
    </section>
  );
}

export function MetersView({ status }: ViewProps) {
  const v = useReading(status);
  const { r } = v;
  return (
    <div className={c("meters")}>
      <RoundGauge size={330} frac={v.fwdFrac} ticks={powerTicks(v.fFull)} value={fmtWatts(r?.forward, v.fFull)} unit="W"
                  color="var(--gm-fwd)" label="Forward" sub={`Peak ${fmtWatts(r?.peakForward, v.fFull)} W`} peak={v.peakFrac} />
      <div className={c("meters-side")}>
        <div className={c("meters-pair")}>
          <RoundGauge size={210} frac={v.refFrac} ticks={[{ at: 0, label: "0" }, { at: 0.5, label: `${v.rFull / 2}` }, { at: 1, label: `${v.rFull}` }]}
                      value={fmtWatts(r?.reflected, v.rFull)} unit="W" color="var(--gm-refl)" label="Reflected" sub={`${v.rFull} W Scale`} />
          <RoundGauge size={210} frac={v.swrFrac} ticks={SWR_TICKS.filter((t) => t.label !== "1.5")} value={fmtSwr(r?.swr)} unit=":1"
                      color={levelColor(v.level)} label="SWR" sub={v.level === "good" ? "Good" : v.level === "warn" ? "Caution" : v.level === "bad" ? "High" : "—"} />
        </div>
        <section className={c("card", "stats")}>
          <Stat label="Net Power" value={fmtWatts(r?.net, v.fFull)} unit="W" />
          <Stat label="Return Loss" value={r?.returnLossDb == null ? "—" : r.returnLossDb.toFixed(1)} unit="dB" />
          <Stat label="Reading" text={v.peakHold ? "Peak Hold" : "Normal"} />
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, unit, text }: { label: string; value?: string; unit?: string; text?: string }) {
  return (
    <div>
      <div className={c("stat-label")}>{label}</div>
      {text ? <div className={c("stat-text")}>{text}</div>
        : <div className={c("stat-value", "mono")}>{value} <span className={c("unit")}>{unit}</span></div>}
    </div>
  );
}

/* ───────────────────────── Bar graphs: segmented LED bars ───────────────────────── */

const SEGMENTS = 40;

function SegBar({ name, value, unit, sub, frac, color, ticks, peak, zones }: {
  name: string; value: string; unit: string; sub: string; frac: number; color?: string;
  ticks: { at: number; label: string }[]; peak?: number | null; zones?: boolean;
}) {
  const on = Math.round(frac * SEGMENTS);
  const peakSeg = peak != null && peak > 0 ? Math.max(0, Math.round(peak * SEGMENTS) - 1) : -1;
  return (
    <section className={c("card", "bar-card")} aria-label={name}>
      <div>
        <div className={c("label")}>{name}</div>
        <div className={c("bar-value", "mono")}>{value}<span className={c("unit")}>{unit}</span></div>
        <div className={c("sub")}>{sub}</div>
      </div>
      <div>
        <div className={c("segs")} role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)} aria-valuetext={`${value}${unit}`}>
          {Array.from({ length: SEGMENTS }, (_, i) => {
            const f = (i + 0.5) / SEGMENTS;
            const zoneColor = zones ? levelColor(f < swrPos(1.5) ? "good" : f < swrPos(2) ? "warn" : "bad") : color!;
            const lit = i < on;
            const isPeak = i === peakSeg && !lit;
            return <span key={i} style={{
              background: lit ? zoneColor : isPeak ? "var(--fg-0)" : zones ? zoneColor : "var(--gm-track)",
              opacity: lit || isPeak ? 1 : zones ? 0.22 : 1,
            }} />;
          })}
        </div>
        <div className={c("ticks")}>
          {ticks.map((t) => <span key={t.label} style={{ left: `${t.at * 100}%` }}>{t.label}</span>)}
        </div>
      </div>
    </section>
  );
}

export function BarsView({ status }: ViewProps) {
  const v = useReading(status);
  const { r } = v;
  return (
    <div className={c("bars-view")}>
      <SegBar name="Forward" value={fmtWatts(r?.forward, v.fFull)} unit=" W" sub={`Peak ${fmtWatts(r?.peakForward, v.fFull)} W · ${v.fFull} W Scale`}
              frac={v.fwdFrac} color="var(--gm-fwd)" ticks={powerTicks(v.fFull)} peak={v.peakFrac} />
      <SegBar name="Reflected" value={fmtWatts(r?.reflected, v.rFull)} unit=" W" sub={`${v.rFull} W Scale`}
              frac={v.refFrac} color="var(--gm-refl)" ticks={powerTicks(v.rFull)} />
      <SegBar name="SWR" value={fmtSwr(r?.swr)} unit=":1" sub={`Return Loss ${r?.returnLossDb == null ? "—" : `${r.returnLossDb.toFixed(1)} dB`}`}
              frac={v.swrFrac} ticks={SWR_TICKS} zones />
    </div>
  );
}

/* ───────────────────────── Antique: brass and paper ───────────────────────── */

function AntiqueMeter({ title, unitLabel, frac, ticks, redFrom, reading }: {
  title: string; unitLabel: string; frac: number; ticks: { at: number; label: string }[]; redFrom: number | null; reading: string;
}) {
  const W = 356, H = 240, cx = 178, cy = 226, r = 156;
  const a = (f: number) => 140 - 100 * f;
  const [nx, ny] = pt(cx, cy, r + 10, a(frac));
  const [bx, by] = pt(cx, cy, -22, a(frac));
  return (
    <figure className={c("antique-meter")}>
      <div className={c("bezel")}>
        <div className={c("face")}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title} ${reading}`}>
            <path d={arc(cx, cy, r - 26, 140, 40)} fill="none" stroke="var(--gm-mirror)" strokeWidth={5} />
            {redFrom != null && <path d={arc(cx, cy, r + 4, a(redFrom), 40)} fill="none" stroke="#a3261b" strokeWidth={7} />}
            <path d={arc(cx, cy, r, 140, 40)} fill="none" stroke="var(--gm-ink)" strokeWidth={1.6} />
            {Array.from({ length: 51 }, (_, i) => {
              const major = i % 10 === 0, mid = i % 5 === 0;
              const L = major ? 16 : mid ? 11 : 6;
              const [x0, y0] = pt(cx, cy, r, a(i / 50)); const [x1, y1] = pt(cx, cy, r + L, a(i / 50));
              return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--gm-ink)" strokeWidth={major ? 1.6 : 1} />;
            })}
            {ticks.map((t) => {
              const [x, y] = pt(cx, cy, r + 30, a(t.at));
              return <text key={t.label} x={x} y={y + 5} textAnchor="middle" className={c("serif")} fontSize={17} fill="var(--gm-ink)">{t.label}</text>;
            })}
            <text x={cx} y={cy - 70} textAnchor="middle" className={c("serif")} fontSize={22} letterSpacing={3} fill="var(--gm-ink)">{unitLabel}</text>
            <text x={cx} y={cy - 48} textAnchor="middle" className={c("serif")} fontStyle="italic" fontSize={12} fill="var(--gm-ink)" opacity={0.75}>GM-102 · R.F. Power</text>
            <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="var(--gm-needle)" strokeWidth={2.2} className={c("needle")} />
            <line x1={cx} y1={cy} x2={bx} y2={by} stroke="var(--gm-needle)" strokeWidth={6} strokeLinecap="round" />
            <circle cx={cx} cy={cy} r={13} fill="var(--gm-brass-dark)" /><circle cx={cx} cy={cy} r={5} fill="var(--gm-brass)" />
          </svg>
        </div>
      </div>
      <figcaption className={c("plaque")}>{title} · {reading}</figcaption>
    </figure>
  );
}

export function AntiqueView({ status }: ViewProps) {
  const v = useReading(status);
  const { r } = v;
  return (
    <div className={c("antique")}>
      <div className={c("antique-row")}>
        <AntiqueMeter title="FORWARD" unitLabel="WATTS" frac={v.fwdFrac} ticks={powerTicks(v.fFull)} redFrom={null}
                      reading={`${fmtWatts(r?.forward, v.fFull)} W`} />
        <AntiqueMeter title="S.W.R." unitLabel="S W R" frac={v.swrFrac} ticks={SWR_TICKS.filter((t) => t.label !== "1.5")} redFrom={swrPos(2)}
                      reading={`${fmtSwr(r?.swr)} : 1`} />
      </div>
      <p className={c("engraving")}>
        Reflected {fmtWatts(r?.reflected, v.rFull)} W · Return Loss {r?.returnLossDb == null ? "—" : `${r.returnLossDb.toFixed(1)} dB`} · {v.peakHold ? "Peak Hold" : "Normal"}
      </p>
    </div>
  );
}

/* ───────────────────────── Nixie: glowing tubes ───────────────────────── */

/** Characters for the tubes: digits padded to a fixed count, with the decimal point as its own small tube. */
function tubeChars(value: number | null | undefined, digits: number, decimals: number) {
  if (value == null) return Array.from({ length: digits }, () => " ");
  const s = value.toFixed(decimals);
  const [int, frac] = s.split(".");
  const intDigits = digits - (frac?.length ?? 0);
  const padded = int.length > intDigits ? int.slice(-intDigits) : int.padStart(intDigits, "0");
  return [...padded, ...(frac ? [".", ...frac] : [])];
}

function Tubes({ chars }: { chars: string[] }) {
  return (
    <>
      {chars.map((ch, i) => ch === "."
        ? <span key={i} className={c("tube-dot")}><span /></span>
        : (
          <span key={i} className={c("tube")}>
            <span aria-hidden className={c("tube-ghost")}>8</span>
            <span className={c("tube-digit")}>{ch}</span>
            <span aria-hidden className={c("tube-mesh")} />
          </span>
        ))}
    </>
  );
}

function NixieGroup({ label, chars, unit, frac, color, text }: { label: string; chars: string[]; unit: string; frac: number; color: string; text: string }) {
  return (
    <section className={c("nixie-group")} aria-label={`${label} ${text}`}>
      <div className={c("nixie-label")}>{label}</div>
      <div className={c("plinth")} aria-hidden><Tubes chars={chars} /><span className={c("nixie-unit")}>{unit}</span></div>
      <div className={c("neon-track")}><span style={{ width: `calc(${frac * 100}% - 6px)`, background: color, boxShadow: `0 0 8px ${color}, 0 0 16px ${color}` }} /></div>
    </section>
  );
}

export function NixieView({ status }: ViewProps) {
  const v = useReading(status);
  const { r } = v;
  const fwdDecimals = v.fFull > 20 ? 0 : 1;
  const refDecimals = v.rFull > 20 ? 0 : 1;
  const swr = r?.swr == null ? null : Math.min(r.swr, 9.99);
  return (
    <div className={c("nixie")}>
      <div className={c("nixie-row")}>
        <NixieGroup label="FORWARD" chars={tubeChars(r?.forward, 4, fwdDecimals)} unit="W" frac={v.fwdFrac} color="var(--gm-fwd)" text={`${fmtWatts(r?.forward, v.fFull)} W`} />
        <NixieGroup label="REFLECTED" chars={tubeChars(r?.reflected, 3, refDecimals)} unit="W" frac={v.refFrac} color="var(--gm-refl)" text={`${fmtWatts(r?.reflected, v.rFull)} W`} />
      </div>
      <div className={c("nixie-row")}>
        <NixieGroup label="SWR" chars={tubeChars(swr, 3, 2)} unit=":1" frac={v.swrFrac} color={levelColor(v.level)} text={fmtSwr(r?.swr)} />
        <div className={c("nixie-stats")}>
          <span>Peak <b>{fmtWatts(r?.peakForward, v.fFull)} W</b></span>
          <span>Return Loss <b>{r?.returnLossDb == null ? "—" : `${r.returnLossDb.toFixed(1)} dB`}</b></span>
          <span>Mode <b>{v.peakHold ? "Peak Hold" : "Normal"}</b></span>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Strip: the essentials, for a very small window ───────────────────────── */

export function StripView({ status }: ViewProps) {
  const v = useReading(status);
  const { r } = v;
  return (
    <div className={c("strip")}>
      <section className={c("strip-cell")} aria-label={`Forward ${fmtWatts(r?.forward, v.fFull)} watts`}>
        <span className={c("label")}>Forward</span>
        <span className={c("strip-value", "mono")}>{fmtWatts(r?.forward, v.fFull)}<span className={c("unit")}> W</span></span>
        <span className={c("strip-bar")} aria-hidden><span style={{ width: `${v.fwdFrac * 100}%`, background: "var(--gm-fwd)" }} /></span>
      </section>
      <section className={c("strip-cell")} aria-label={`SWR ${fmtSwr(r?.swr)}`}>
        <span className={c("label")}>SWR</span>
        <span className={c("strip-value", "mono")} style={{ color: v.level ? levelColor(v.level) : undefined }}>{fmtSwr(r?.swr)}</span>
        <span className={c("strip-bar")} aria-hidden><span style={{ width: `${v.swrFrac * 100}%`, background: levelColor(v.level) }} /></span>
      </section>
    </div>
  );
}

/* ───────────────────────── Fit: scale a view to fill the space it's given ───────────────────────── */

/**
 * Lays its children out at a fixed design width, then scales the result to
 * fit the available width and height. So the meters grow and shrink with the
 * window, and nothing scrolls. `wide` is used for landscape space, `narrow`
 * (a stacked layout) for portrait space.
 */
export function FitStage({ wide, narrow, children }: { wide: number; narrow: number; children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [contentHeight, setContentHeight] = useState(0);

  useLayoutEffect(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i) return;
    const measure = () => {
      setBox({ w: o.clientWidth, h: o.clientHeight });
      setContentHeight(i.offsetHeight);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, []);

  const designWidth = box.w > 0 && box.h > 0 && box.w / box.h < 0.95 ? narrow : wide;
  const scale = box.w === 0 ? 1
    : Math.max(0.1, Math.min(box.w / designWidth, contentHeight > 0 && box.h > 0 ? box.h / contentHeight : Infinity, 4));
  return (
    <div ref={outer} className={c("fit")}>
      <div style={{ width: designWidth * scale, height: contentHeight * scale }}>
        <div ref={inner} className={c("stage")} style={{ width: designWidth, transform: `scale(${scale})` }}>{children}</div>
      </div>
    </div>
  );
}
