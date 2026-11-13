// Health Connect data as the phone hands it over: plain records already mapped from the platform
// types, and the rules for when to read. The daily aggregation lives in healthDaily.ts.

/** What a stored metric measures. rhr is a recorded resting heart rate; rhr_sleep is the lowest 5-minute sleep average, derived here. */
export const METRIC_KINDS = ["hrv_rmssd", "sleep_min", "sleep_deep_min", "sleep_rem_min", "rhr", "rhr_sleep", "steps", "exercise_min"] as const;
export type MetricKind = (typeof METRIC_KINDS)[number];

/** The record types a read can cover, named as in HealthRecords. */
export const HEALTH_TYPES = ["hrv", "sleep", "rhr", "heartRate", "steps", "exercise"] as const;
export type HealthType = (typeof HEALTH_TYPES)[number];

/** Which record type each kind comes from. */
export const KIND_TYPE: Readonly<Record<MetricKind, HealthType>> = {
  hrv_rmssd: "hrv",
  sleep_min: "sleep",
  sleep_deep_min: "sleep",
  sleep_rem_min: "sleep",
  rhr: "rhr",
  rhr_sleep: "heartRate",
  steps: "steps",
  exercise_min: "exercise",
};

/** One day's value of one kind from one source app and device. Units: ms (HRV), minutes (sleep, exercise), bpm (rhr, rhr_sleep), count (steps). */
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

/** Minutes east of UTC at the moment a record was taken, when Health Connect says; else the device's zone decides the day. */
export interface HealthZone {
  offset?: number;
}

export interface HrvRecord extends HealthOrigin, HealthZone {
  time: string;
  ms: number;
}

/** A resting heart rate record, or one heart rate sample. */
export interface BpmRecord extends HealthOrigin, HealthZone {
  time: string;
  bpm: number;
}

export type SleepStageName = "awake" | "out_of_bed" | "sleeping" | "light" | "deep" | "rem" | "unknown";

/** An interval record; the offsets are those at its start and end. */
export interface HealthInterval extends HealthOrigin {
  start: string;
  end: string;
  startOffset?: number;
  endOffset?: number;
}

export interface SleepSession extends HealthInterval {
  stages?: { start: string; end: string; stage: SleepStageName }[];
}

export interface StepsRecord extends HealthInterval {
  count: number;
}

export type ExerciseRecord = HealthInterval;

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
export const OVERLAP_DAYS = 7;

/** Opening the app reads at most once an hour after the last attempt; the daily background task and "Sync now" always read. */
export function shouldSyncHealth(lastAttemptIso: string | null, now: Date, reason: SyncReason): boolean {
  if (reason !== "open") return true;
  const last = lastAttemptIso ? Date.parse(lastAttemptIso) : NaN;
  if (Number.isNaN(last)) return true;
  const elapsed = now.getTime() - last;
  return elapsed < 0 || elapsed >= HOUR_MS;
}

const startOfLocalDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/**
 * The days to write for one record type. It starts at local midnight so a day is written whole.
 * The first sync reaches 30 days back; later ones start a week before the last sync (Mi Fitness
 * uploads late), never further back than 30 days. Read raw records from `rawReadStart(from)`.
 */
export function healthReadWindow(lastSyncIso: string | null, now: Date): { from: Date; to: Date } {
  const earliest = now.getTime() - BACKFILL_DAYS * DAY_MS;
  const last = lastSyncIso ? Date.parse(lastSyncIso) : NaN;
  const from = Number.isNaN(last) || last > now.getTime() ? earliest : Math.max(last - OVERLAP_DAYS * DAY_MS, earliest);
  return { from: startOfLocalDay(new Date(from)), to: now };
}

/** Where to start reading raw records for days from `from`: a day earlier, so sleep that began the evening before (16 hours at most) and records crossing midnight are whole. */
export const rawReadStart = (from: Date) => new Date(from.getFullYear(), from.getMonth(), from.getDate() - 1);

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
/** Packages under com.android.healthconnect.phone are the phone's own Health Connect data. */
const PHONE_SOURCE = "com.android.healthconnect.phone";

export function describeHealthSource(o: HealthOrigin): string {
  const app = o.source.startsWith(PHONE_SOURCE) ? "This phone" : (SOURCE_APPS[o.source] ?? o.source);
  return [app, o.device].filter(Boolean).join(" · ");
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

/** The metric_sample columns an export reads and an import writes. */
export const METRIC_COLUMNS = "day, kind, value, source, device";
