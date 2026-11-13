import { KIND_TYPE, type BpmRecord, type HealthOrigin, type HealthRecords, type HealthType, type MetricKind, type MetricSample, type SleepSession } from "./health";
import { localDay as deviceDay } from "./prEntry";

// Turns raw Health Connect records into one value per day, kind and source device.

const MIN_MS = 60_000;
const HRV_MAX_MS = 300;
const RHR_MIN = 25;
const RHR_MAX = 150;
const SLEEP_MAX_MIN = 16 * 60;
const EXERCISE_MAX_MIN = 24 * 60;
/** Derived sleep heart rate (rhr_sleep): 5-minute bins, each needing 2 samples, and at least 6 such bins (30 minutes). */
const BIN_MS = 5 * MIN_MS;
const BIN_MIN_SAMPLES = 2;
const MIN_BINS = 6;
const NOT_ASLEEP = new Set(["awake", "out_of_bed", "unknown"]);

type Day = (d: Date) => string;
type Span = [number, number];
interface SleepWindow {
  start: number;
  end: number;
  /** The wake-up day. */
  day: string;
}

const ms = (iso: string) => Date.parse(iso);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const originKey = (o: HealthOrigin) => `${o.source}\u0001${o.device}`;

/** The calendar day of a moment: in the record's own zone when it has one, else the device's. */
function dayAt(iso: string, offset: number | undefined, day: Day): string {
  const t = ms(iso);
  return offset === undefined ? day(new Date(t)) : new Date(t + offset * MIN_MS).toISOString().slice(0, 10);
}

function byOrigin<T extends HealthOrigin>(rows: readonly T[] | undefined): T[][] {
  const out = new Map<string, T[]>();
  for (const r of rows ?? []) out.set(originKey(r), [...(out.get(originKey(r)) ?? []), r]);
  return [...out.values()];
}

/** Collects values per key: a map from key to the numbers that fell on it. */
function push<K>(map: Map<K, number[]>, key: K, value: number) {
  map.set(key, [...(map.get(key) ?? []), value]);
}

/** Total length of a set of spans in minutes, overlaps counted once. */
function unionMinutes(spans: Span[]): number {
  let total = 0;
  let end = -Infinity;
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    if (b > end) total += (b - Math.max(a, end)) / MIN_MS;
    end = Math.max(end, b);
  }
  return total;
}

/** Sleep sessions with the day they ended on; sessions with no length or longer than 16 hours are dropped. */
function sleepWindows(sleep: readonly SleepSession[] | undefined, day: Day): SleepWindow[] {
  return (sleep ?? []).flatMap((s) => {
    const start = ms(s.start);
    const end = ms(s.end);
    return end > start && (end - start) / MIN_MS <= SLEEP_MAX_MIN ? [{ start, end, day: dayAt(s.end, s.endOffset, day) }] : [];
  });
}

/** Sleep sessions of all sources as non-overlapping spans: what to read heart rate for. */
export function mergedSleepSpans(sleep: readonly SleepSession[] | undefined): { start: string; end: string }[] {
  const out: Span[] = [];
  for (const w of sleepWindows(sleep, deviceDay).sort((x, y) => x.start - y.start)) {
    const last = out[out.length - 1];
    if (last && w.start <= last[1]) last[1] = Math.max(last[1], w.end);
    else out.push([w.start, w.end]);
  }
  return out.map(([a, b]) => ({ start: new Date(a).toISOString(), end: new Date(b).toISOString() }));
}

const windowAt = (t: number, windows: readonly SleepWindow[]) => windows.find((w) => t >= w.start && t <= w.end);

function row(o: HealthOrigin, day: string, kind: MetricKind, value: number): MetricSample {
  return { day, kind, value, source: o.source, device: o.device };
}

/** Minutes asleep on the day each session ended; deep and REM only when a session has stages. Overlapping sessions count once. */
function sleepRows(sleep: readonly SleepSession[] | undefined, day: Day): MetricSample[] {
  const out: MetricSample[] = [];
  for (const sessions of byOrigin(sleep)) {
    const days = new Map<string, { asleep: Span[]; deep: Span[]; rem: Span[] }>();
    for (const s of sessions) {
      const [w] = sleepWindows([s], day);
      if (!w) continue;
      const t = days.get(w.day) ?? { asleep: [], deep: [], rem: [] };
      if (s.stages?.length) {
        for (const st of s.stages) {
          const span: Span = [ms(st.start), ms(st.end)];
          if (!(span[1] > span[0])) continue;
          if (!NOT_ASLEEP.has(st.stage)) t.asleep.push(span);
          if (st.stage === "deep") t.deep.push(span);
          if (st.stage === "rem") t.rem.push(span);
        }
      } else t.asleep.push([w.start, w.end]);
      days.set(w.day, t);
    }
    for (const [d, t] of days) {
      const asleep = unionMinutes(t.asleep);
      if (asleep <= 0 || asleep > SLEEP_MAX_MIN) continue;
      out.push(row(sessions[0]!, d, "sleep_min", Math.round(asleep)));
      if (t.deep.length) out.push(row(sessions[0]!, d, "sleep_deep_min", Math.round(unionMinutes(t.deep))));
      if (t.rem.length) out.push(row(sessions[0]!, d, "sleep_rem_min", Math.round(unionMinutes(t.rem))));
    }
  }
  return out;
}

/** Mean RMSSD per day. A reading taken during sleep belongs to the wake-up day and, when a day has any, they count alone. */
function hrvRows(r: HealthRecords, windows: readonly SleepWindow[], day: Day): MetricSample[] {
  const out: MetricSample[] = [];
  for (const recs of byOrigin(r.hrv)) {
    const asleep = new Map<string, number[]>();
    const awake = new Map<string, number[]>();
    for (const h of recs) {
      if (!(h.ms > 0 && h.ms <= HRV_MAX_MS)) continue;
      const w = windowAt(ms(h.time), windows);
      if (w) push(asleep, w.day, h.ms);
      else push(awake, dayAt(h.time, h.offset, day), h.ms);
    }
    for (const d of new Set([...asleep.keys(), ...awake.keys()])) {
      out.push(row(recs[0]!, d, "hrv_rmssd", Math.round(mean(asleep.get(d) ?? awake.get(d)!) * 10) / 10));
    }
  }
  return out;
}

const validBpm = (r: BpmRecord) => r.bpm >= RHR_MIN && r.bpm <= RHR_MAX;

/** rhr: the day's lowest recorded resting heart rate. rhr_sleep: the lowest 5-minute average during sleep, from heart rate samples (never daytime ones). */
function rhrRows(r: HealthRecords, windows: readonly SleepWindow[], day: Day): MetricSample[] {
  const out: MetricSample[] = [];
  for (const recs of byOrigin(r.rhr)) {
    const days = new Map<string, number[]>();
    for (const x of recs.filter(validBpm)) push(days, dayAt(x.time, x.offset, day), x.bpm);
    for (const [d, bpm] of days) out.push(row(recs[0]!, d, "rhr", Math.round(Math.min(...bpm))));
  }
  for (const samples of byOrigin(r.heartRate)) {
    const bins = new Map<string, Map<number, number[]>>();
    const seen = new Set<string>();
    for (const s of samples.filter(validBpm)) {
      const t = ms(s.time);
      const w = windowAt(t, windows);
      if (!w || seen.has(s.time)) continue;
      seen.add(s.time);
      const perDay = bins.get(w.day) ?? new Map<number, number[]>();
      push(perDay, Math.floor(t / BIN_MS), s.bpm);
      bins.set(w.day, perDay);
    }
    for (const [d, perDay] of bins) {
      const means = [...perDay.values()].filter((v) => v.length >= BIN_MIN_SAMPLES).map(mean);
      if (means.length >= MIN_BINS) out.push(row(samples[0]!, d, "rhr_sleep", Math.round(Math.min(...means))));
    }
  }
  return out;
}

/** A per-day sum of `value` over intervals, keyed on the day each starts. */
function totalRows<T extends HealthOrigin & { start: string; startOffset?: number }>(rows: readonly T[] | undefined, kind: MetricKind, day: Day, value: (x: T) => number): MetricSample[] {
  const out: MetricSample[] = [];
  for (const recs of byOrigin(rows)) {
    const days = new Map<string, number>();
    for (const x of recs) {
      const v = value(x);
      const d = dayAt(x.start, x.startOffset, day);
      if (v > 0 && Number.isFinite(v)) days.set(d, (days.get(d) ?? 0) + v);
    }
    for (const [d, v] of days) out.push(row(recs[0]!, d, kind, Math.round(v)));
  }
  return out;
}

/**
 * Daily rows from raw records, one per day, kind, source and device (sources are never merged).
 * HRV is the mean RMSSD, preferring readings taken during sleep. Sleep is minutes asleep (awake and
 * out-of-bed time excluded, overlapping sessions counted once) on the day the session ended, plus
 * deep and REM when stages exist. rhr is the day's lowest resting heart rate record; rhr_sleep is
 * derived from sleep heart rate, never from daytime. Steps and exercise are daily totals.
 * Impossible values are skipped. A record's own zone offset decides its day when it has one;
 * otherwise `localDay` does (default: this device's local day).
 */
export function dailyMetrics(records: HealthRecords, localDay: Day = deviceDay): MetricSample[] {
  const windows = sleepWindows(records.sleep, localDay);
  const exerciseMin = (e: { start: string; end: string }) => ((ms(e.end) - ms(e.start)) / MIN_MS <= EXERCISE_MAX_MIN ? (ms(e.end) - ms(e.start)) / MIN_MS : 0);
  return [
    ...sleepRows(records.sleep, localDay),
    ...hrvRows(records, windows, localDay),
    ...rhrRows(records, windows, localDay),
    ...totalRows(records.steps, "steps", localDay, (s) => s.count),
    ...totalRows(records.exercise, "exercise_min", localDay, exerciseMin),
  ];
}

/**
 * The rows safe to write: those of a type that was read, for days from that type's window start on.
 * Earlier days were only partly covered by the read, so their totals would overwrite complete ones.
 */
export function keepHealthRows(rows: readonly MetricSample[], from: Partial<Record<HealthType, Date>>, localDay: Day = deviceDay): MetricSample[] {
  return rows.filter((r) => {
    const start = from[KIND_TYPE[r.kind]];
    return !!start && r.day >= localDay(start);
  });
}
