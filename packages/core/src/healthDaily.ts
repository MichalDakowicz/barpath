import type { BpmRecord, HealthOrigin, HealthRecords, MetricKind, MetricSample, SleepSession } from "./health";
import { localDay as deviceDay } from "./prEntry";

// Turns raw Health Connect records into one value per day, kind and source device.

const MIN_MS = 60_000;
const HRV_MAX_MS = 300;
const RHR_MIN = 25;
const RHR_MAX = 150;
const SLEEP_MAX_MIN = 16 * 60;
const EXERCISE_MAX_MIN = 24 * 60;
/** Derived resting heart rate: 5-minute bins of sleep heart rate, each needing 2 samples, and at least 6 such bins (30 minutes). */
const BIN_MS = 5 * MIN_MS;
const BIN_MIN_SAMPLES = 2;
const MIN_BINS = 6;
const NOT_ASLEEP = new Set(["awake", "out_of_bed", "unknown"]);

type Day = (d: Date) => string;
interface SleepWindow {
  start: number;
  end: number;
  /** The wake-up day. */
  day: string;
}

const ms = (iso: string) => Date.parse(iso);
const minutes = (start: string, end: string) => (ms(end) - ms(start)) / MIN_MS;
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const originKey = (o: HealthOrigin) => `${o.source}\u0001${o.device}`;

function byOrigin<T extends HealthOrigin>(rows: readonly T[] | undefined): T[][] {
  const out = new Map<string, T[]>();
  for (const r of rows ?? []) out.set(originKey(r), [...(out.get(originKey(r)) ?? []), r]);
  return [...out.values()];
}

/** Collects values per day: a map from day to the numbers that fell on it. */
function push<K>(map: Map<K, number[]>, key: K, value: number) {
  map.set(key, [...(map.get(key) ?? []), value]);
}

/** Sleep sessions with the day they ended on; sessions with no length or longer than 16 hours are dropped. */
function sleepWindows(sleep: readonly SleepSession[] | undefined, day: Day): SleepWindow[] {
  return (sleep ?? []).flatMap((s) => {
    const start = ms(s.start);
    const end = ms(s.end);
    return end > start && (end - start) / MIN_MS <= SLEEP_MAX_MIN ? [{ start, end, day: day(new Date(end)) }] : [];
  });
}

const windowAt = (t: number, windows: readonly SleepWindow[]) => windows.find((w) => t >= w.start && t <= w.end);

function row(o: HealthOrigin, day: string, kind: MetricKind, value: number): MetricSample {
  return { day, kind, value, source: o.source, device: o.device };
}

/** Minutes asleep on the day each session ended; deep and REM only when the session has stages. */
function sleepRows(sleep: readonly SleepSession[] | undefined, day: Day): MetricSample[] {
  const out: MetricSample[] = [];
  for (const sessions of byOrigin(sleep)) {
    const days = new Map<string, { asleep: number; deep?: number; rem?: number }>();
    for (const s of sessions) {
      const [w] = sleepWindows([s], day);
      if (!w) continue;
      const t = days.get(w.day) ?? { asleep: 0 };
      if (s.stages?.length) {
        for (const st of s.stages) {
          const m = Math.max(0, minutes(st.start, st.end));
          if (!NOT_ASLEEP.has(st.stage)) t.asleep += m;
          if (st.stage === "deep") t.deep = (t.deep ?? 0) + m;
          if (st.stage === "rem") t.rem = (t.rem ?? 0) + m;
        }
      } else t.asleep += minutes(s.start, s.end);
      days.set(w.day, t);
    }
    for (const [d, t] of days) {
      if (t.asleep <= 0 || t.asleep > SLEEP_MAX_MIN) continue;
      out.push(row(sessions[0]!, d, "sleep_min", Math.round(t.asleep)));
      if (t.deep !== undefined) out.push(row(sessions[0]!, d, "sleep_deep_min", Math.round(t.deep)));
      if (t.rem !== undefined) out.push(row(sessions[0]!, d, "sleep_rem_min", Math.round(t.rem)));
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
      const t = ms(h.time);
      const w = windowAt(t, windows);
      if (w) push(asleep, w.day, h.ms);
      else push(awake, day(new Date(t)), h.ms);
    }
    for (const d of new Set([...asleep.keys(), ...awake.keys()])) {
      out.push(row(recs[0]!, d, "hrv_rmssd", Math.round(mean(asleep.get(d) ?? awake.get(d)!) * 10) / 10));
    }
  }
  return out;
}

const validBpm = (r: BpmRecord) => r.bpm >= RHR_MIN && r.bpm <= RHR_MAX;

/** Per source: the day's lowest resting heart rate record; for days without one, the lowest 5-minute sleep average. */
function rhrRows(r: HealthRecords, windows: readonly SleepWindow[], day: Day): MetricSample[] {
  const out: MetricSample[] = [];
  const recorded = new Set<string>();
  for (const recs of byOrigin(r.rhr)) {
    const days = new Map<string, number[]>();
    for (const x of recs.filter(validBpm)) push(days, day(new Date(ms(x.time))), x.bpm);
    for (const [d, bpm] of days) {
      out.push(row(recs[0]!, d, "rhr", Math.round(Math.min(...bpm))));
      recorded.add(`${originKey(recs[0]!)}\u0001${d}`);
    }
  }
  for (const samples of byOrigin(r.heartRate)) {
    const bins = new Map<string, Map<number, number[]>>();
    for (const s of samples.filter(validBpm)) {
      const t = ms(s.time);
      const w = windowAt(t, windows);
      if (!w || recorded.has(`${originKey(s)}\u0001${w.day}`)) continue;
      const perDay = bins.get(w.day) ?? new Map<number, number[]>();
      push(perDay, Math.floor(t / BIN_MS), s.bpm);
      bins.set(w.day, perDay);
    }
    for (const [d, perDay] of bins) {
      const means = [...perDay.values()].filter((v) => v.length >= BIN_MIN_SAMPLES).map(mean);
      if (means.length >= MIN_BINS) out.push(row(samples[0]!, d, "rhr", Math.round(Math.min(...means))));
    }
  }
  return out;
}

/** A per-day sum of `value` over intervals, keyed on the day each starts. */
function totalRows<T extends HealthOrigin & { start: string }>(rows: readonly T[] | undefined, kind: MetricKind, day: Day, value: (x: T) => number): MetricSample[] {
  const out: MetricSample[] = [];
  for (const recs of byOrigin(rows)) {
    const days = new Map<string, number>();
    for (const x of recs) {
      const v = value(x);
      const d = day(new Date(ms(x.start)));
      if (v > 0 && Number.isFinite(v)) days.set(d, (days.get(d) ?? 0) + v);
    }
    for (const [d, v] of days) out.push(row(recs[0]!, d, kind, Math.round(v)));
  }
  return out;
}

/**
 * Daily rows from raw records, one per day, kind, source and device (sources are never merged).
 * HRV is the mean RMSSD, preferring readings taken during sleep. Sleep is minutes asleep (awake and
 * out-of-bed time excluded) on the day the session ended, plus deep and REM when stages exist.
 * Resting heart rate is the day's lowest record, else derived from sleep heart rate, never from daytime.
 * Steps and exercise are daily totals. Impossible values are skipped.
 * `localDay` decides which calendar day a moment belongs to (default: this device's local day).
 */
export function dailyMetrics(records: HealthRecords, localDay: Day = deviceDay): MetricSample[] {
  const windows = sleepWindows(records.sleep, localDay);
  const exerciseMin = (e: { start: string; end: string }) => (minutes(e.start, e.end) <= EXERCISE_MAX_MIN ? minutes(e.start, e.end) : 0);
  return [
    ...sleepRows(records.sleep, localDay),
    ...hrvRows(records, windows, localDay),
    ...rhrRows(records, windows, localDay),
    ...totalRows(records.steps, "steps", localDay, (s) => s.count),
    ...totalRows(records.exercise, "exercise_min", localDay, exerciseMin),
  ];
}
