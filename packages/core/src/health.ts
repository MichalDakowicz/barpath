// Health Connect data as the phone hands it over: plain records already mapped from the platform
// types, and the rules for when to read. The daily aggregation lives in healthDaily.ts.

/** What a stored metric measures. hrv_sdnn and stress are reserved (iOS, later check-ins); nothing writes them yet. */
export const METRIC_KINDS = ["hrv_rmssd", "hrv_sdnn", "sleep_min", "sleep_deep_min", "sleep_rem_min", "rhr", "steps", "exercise_min", "stress"] as const;
export type MetricKind = (typeof METRIC_KINDS)[number];

/** One day's value of one kind from one source app and device. Units: ms (HRV), minutes (sleep, exercise), bpm (RHR), count (steps). */
export interface MetricSample {
  /** Local calendar day, YYYY-MM-DD. Sleep belongs to the day the lifter woke up. */
  day: string;
  kind: MetricKind;
  value: number;
  /** Health Connect data origin: the app package, e.g. com.mi.health. */
  source: string;
  /** Manufacturer and model when the record has them, else "". */
  device: string;
}

/** Where a record came from; records with different origins are never merged. */
export interface HealthOrigin {
  source: string;
  device: string;
}

export interface HrvRecord extends HealthOrigin {
  time: string;
  ms: number;
}

/** A resting heart rate record, or one heart rate sample. */
export interface BpmRecord extends HealthOrigin {
  time: string;
  bpm: number;
}

export type SleepStageName = "awake" | "out_of_bed" | "sleeping" | "light" | "deep" | "rem" | "unknown";

export interface SleepSession extends HealthOrigin {
  start: string;
  end: string;
  stages?: { start: string; end: string; stage: SleepStageName }[];
}

export interface StepsRecord extends HealthOrigin {
  start: string;
  end: string;
  count: number;
}

export interface ExerciseRecord extends HealthOrigin {
  start: string;
  end: string;
}

/** Everything one read found; a type that was not granted or has no data is simply absent. */
export interface HealthRecords {
  hrv?: HrvRecord[];
  rhr?: BpmRecord[];
  /** Only samples taken during sleep matter; daytime samples are ignored. */
  heartRate?: BpmRecord[];
  sleep?: SleepSession[];
  steps?: StepsRecord[];
  exercise?: ExerciseRecord[];
}

export type SyncReason = "open" | "background" | "manual";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** First connect reads this far back; later reads never go further than this. */
export const BACKFILL_DAYS = 30;
/** Later reads start this long before the last sync, to catch data the watch uploaded late. */
export const OVERLAP_DAYS = 2;

/** Opening the app reads at most once an hour; the daily background task and "Sync now" always read. */
export function shouldSyncHealth(lastSyncIso: string | null, now: Date, reason: SyncReason): boolean {
  if (reason !== "open") return true;
  const last = lastSyncIso ? Date.parse(lastSyncIso) : NaN;
  if (Number.isNaN(last)) return true;
  const elapsed = now.getTime() - last;
  return elapsed < 0 || elapsed >= HOUR_MS;
}

const startOfLocalDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/**
 * The time range to read. It starts at local midnight so a day is always read whole (a partial
 * steps total would overwrite a complete one). The first sync reaches 30 days back; later ones start
 * two days before the last sync, never further back than 30 days.
 */
export function healthReadWindow(lastSyncIso: string | null, now: Date): { from: Date; to: Date } {
  const earliest = now.getTime() - BACKFILL_DAYS * DAY_MS;
  const last = lastSyncIso ? Date.parse(lastSyncIso) : NaN;
  const from = Number.isNaN(last) || last > now.getTime() ? earliest : Math.max(last - OVERLAP_DAYS * DAY_MS, earliest);
  return { from: startOfLocalDay(new Date(from)), to: now };
}

const SOURCE_APPS: Readonly<Record<string, string>> = {
  "com.mi.health": "Mi Fitness",
  "com.xiaomi.wearable": "Mi Fitness",
  "com.google.android.apps.fitness": "Google Fit",
  "com.google.android.apps.healthdata": "Health Connect",
  "com.sec.android.app.shealth": "Samsung Health",
  "com.fitbit.FitbitMobile": "Fitbit",
  "com.garmin.android.apps.connectmobile": "Garmin Connect",
  "com.huawei.health": "Huawei Health",
};

/** "Mi Fitness · Xiaomi Redmi Watch 5": the app's name when known, else its package, then the device. */
export function describeHealthSource(o: HealthOrigin): string {
  return [SOURCE_APPS[o.source] ?? o.source, o.device].filter(Boolean).join(" · ");
}

/** "just now", "12 min ago", "3 h ago", then whole days. */
export function syncedAgo(iso: string, now: Date): string {
  const min = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h ago`;
  const d = Math.floor(min / (24 * 60));
  return d === 1 ? "yesterday" : `${d} days ago`;
}
