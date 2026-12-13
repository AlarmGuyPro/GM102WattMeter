// Screen reader support: a live region for spoken messages, and the rules for
// what gets spoken. Readings change many times a second, so they are never
// announced continuously: only on events (keying up, alarms, new ports) and on
// request (the R key).
import { useCallback, useEffect, useRef, useState } from "react";
import type { AlarmLevel } from "./alarm";
import type { MeterStatus } from "./client";
import { fmtSwr, fmtWatts } from "./geometry";
import { c } from "./styles";

export interface Announcement { text: string; n: number; assertive: boolean }
export type Say = (text: string, assertive?: boolean) => void;

export function useAnnouncer(): { message: Announcement; say: Say } {
  const [message, setMessage] = useState<Announcement>({ text: "", n: 0, assertive: false });
  const say = useCallback<Say>((text, assertive = false) => setMessage((m) => ({ text, n: m.n + 1, assertive })), []);
  return { message, say };
}

/** Visually hidden; screen readers speak what appears here. */
export function LiveRegion({ message }: { message: Announcement }) {
  // A trailing no-break space on every other message makes a repeated text count as a change.
  const text = message.text ? message.text + (message.n % 2 ? " " : "") : "";
  return (
    <>
      <div className={c("sr-only")} role="status" aria-live="polite" aria-atomic="true">{message.assertive ? "" : text}</div>
      <div className={c("sr-only")} role="alert" aria-live="assertive" aria-atomic="true">{message.assertive ? text : ""}</div>
    </>
  );
}

/** The current reading as a sentence. */
export function spokenReading(status: MeterStatus | null): string {
  const r = status?.reading;
  if (!status || status.state === "Disconnected") return "Not connected.";
  if (status.state !== "Connected" || !r) return "No reading from the meter.";
  const watts = (w: number, full: number) => `${fmtWatts(w, full)} ${fmtWatts(w, full) === "1" ? "watt" : "watts"}`;
  const swr = r.swr == null ? "SWR not available" : `SWR ${fmtSwr(r.swr).replace(">10", "over 10")}`;
  if (r.forward < 0.1) return "No transmit power. Forward 0 watts.";
  return `Forward ${watts(r.forward, r.forwardFullScale)}, reflected ${watts(r.reflected, r.reflectedFullScale)}, ${swr}.`;
}

/** Forward power at or above this counts as transmitting. */
const KEYED_WATTS = 1;
/** Wait this long after keying up before speaking, so the reading has settled. */
const SETTLE_MS = 1200;
/** Power must stay off this long before the next key-up is announced again. */
const UNKEY_MS = 1500;

/**
 * Speaks the reading once shortly after each key-up, and speaks alarm changes.
 * `enabled` is the user's "announce" preference.
 */
export function useReadingAnnouncements(status: MeterStatus | null, alarm: AlarmLevel, enabled: boolean, say: Say) {
  const latest = useRef(status);
  latest.current = status;
  const keyedSince = useRef<number | null>(null);
  const lastKeyed = useRef(0);
  const spoke = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => {
      const s = latest.current;
      const now = performance.now();
      const keyed = s?.state === "Connected" && (s.reading?.forward ?? 0) >= KEYED_WATTS;
      if (keyed) {
        lastKeyed.current = now;
        keyedSince.current ??= now;
        if (!spoke.current && now - keyedSince.current >= SETTLE_MS) {
          spoke.current = true;
          say(spokenReading(s));
        }
      } else if (keyedSince.current != null && now - lastKeyed.current >= UNKEY_MS) {
        keyedSince.current = null;
        spoke.current = false;
      }
    }, 200);
    return () => clearInterval(id);
  }, [enabled, say]);

  const prevAlarm = useRef<AlarmLevel>("none");
  useEffect(() => {
    const was = prevAlarm.current;
    prevAlarm.current = alarm;
    if (!enabled || alarm === was) return;
    const swr = fmtSwr(latest.current?.reading?.swr).replace(">10", "over 10");
    if (alarm === "bad") say(`Warning: SWR is high, ${swr}.`, true);
    else if (alarm === "warn" && was === "none") say(`Caution: SWR is ${swr}.`, true);
    else if (alarm === "warn") say(`SWR is down to ${swr}, still above the caution level.`);
    else say("SWR alarm cleared.");
  }, [alarm, enabled, say]);
}
