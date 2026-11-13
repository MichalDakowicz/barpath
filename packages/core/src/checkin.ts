import type { Level } from "./feedback";
import { MUSCLE_LABEL, MUSCLES, type Muscle } from "./muscles";
import type { Workout } from "./plan";
import { localDay } from "./prEntry";

// The morning check-in: stress, fatigue and per-muscle soreness on 1 to 5 (1 is the good end),
// plus an optional sleep estimate. One per local day; needs no watch.

export type Score = 1 | 2 | 3 | 4 | 5;

export interface Checkin {
  id: string;
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  stress?: Score;
  fatigue?: Score;
  /** Only the muscles the lifter rated. */
  soreness: Partial<Record<Muscle, Score>>;
  /** Hours slept, asked only when the watch has no sleep for the day. */
  sleepH?: number;
  updatedAt: string;
}

/** `checkin` as Supabase returns it. */
export interface CheckinRow {
  id: string;
  day: string;
  stress: number | null;
  fatigue: number | null;
  soreness: Record<string, number> | null;
  sleep_h: number | string | null;
  updated_at: string;
}

export const CHECKIN_COLUMNS = "id, day, stress, fatigue, soreness, sleep_h, updated_at";

export const SLEEP_MIN_H = 0;
export const SLEEP_MAX_H = 14;
const SLEEP_STEP = 0.5;
const SLEEP_START = 7;

const isScore = (v: unknown): v is Score => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;
const isSleep = (v: unknown): v is number => typeof v === "number" && v >= SLEEP_MIN_H && v <= SLEEP_MAX_H && Number.isInteger(v * 2);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** The valid entries of a soreness object; unknown muscles and values outside 1 to 5 are dropped. */
function cleanSoreness(v: unknown): Checkin["soreness"] {
  const out: Checkin["soreness"] = {};
  if (typeof v !== "object" || v === null || Array.isArray(v)) return out;
  for (const m of MUSCLES) {
    const s = (v as Record<string, unknown>)[m];
    if (isScore(s)) out[m] = s;
  }
  return out;
}

export function checkinFromRow(r: CheckinRow): Checkin {
  const sleep = r.sleep_h === null ? undefined : Number(r.sleep_h);
  return {
    id: r.id,
    day: r.day,
    ...(isScore(r.stress) && { stress: r.stress }),
    ...(isScore(r.fatigue) && { fatigue: r.fatigue }),
    soreness: cleanSoreness(r.soreness),
    ...(isSleep(sleep) && { sleepH: sleep }),
    updatedAt: r.updated_at,
  };
}

/** The editable columns; a missing answer is sent as null, so saving a day replaces it whole. */
export const checkinToRow = (c: Checkin) => ({
  id: c.id,
  day: c.day,
  stress: c.stress ?? null,
  fatigue: c.fatigue ?? null,
  soreness: c.soreness,
  sleep_h: c.sleepH ?? null,
});

/** A check-in from an export file, cleaned; null when it can't be trusted (no id, bad day, or nothing answered). */
export function parseCheckin(raw: Record<string, unknown>): Checkin | null {
  if (typeof raw.id !== "string" || !raw.id || !isDay(raw.day) || typeof raw.updatedAt !== "string") return null;
  const checkin: Checkin = {
    id: raw.id,
    day: raw.day,
    ...(isScore(raw.stress) && { stress: raw.stress }),
    ...(isScore(raw.fatigue) && { fatigue: raw.fatigue }),
    soreness: cleanSoreness(raw.soreness),
    ...(isSleep(raw.sleepH) && { sleepH: raw.sleepH }),
    updatedAt: raw.updatedAt,
  };
  return checkin.stress || checkin.fatigue || checkin.sleepH !== undefined || Object.keys(checkin.soreness).length ? checkin : null;
}

/** One check-in per id and per day: the most recently updated wins, and the list keeps its order. */
export function dedupeCheckins(checkins: readonly Checkin[]): Checkin[] {
  const byDay = new Map<string, Checkin>();
  for (const c of checkins) {
    const old = byDay.get(c.day);
    if (!old || c.updatedAt > old.updatedAt) byDay.set(c.day, c);
  }
  const ids = new Set<string>();
  return checkins.filter((c) => byDay.get(c.day) === c && !ids.has(c.id) && ids.add(c.id));
}

/** Next sleep estimate for the stepper: it starts at 7 h when empty, then moves by half hours within 0 to 14. */
export function stepSleep(hours: number | undefined, dir: 1 | -1): number {
  if (hours === undefined) return SLEEP_START;
  return Math.min(SLEEP_MAX_H, Math.max(SLEEP_MIN_H, hours + dir * SLEEP_STEP));
}

/** A soreness level back on the 1 to 5 scale, for showing an answer given as feedback: 0 is 1, 1 is 2, 2 is 4. */
export const scoreFromLevel = (l: Level): Score => (l === 0 ? 1 : l === 1 ? 2 : 4);

/** Soreness as `session_feedback` keeps it: 1 is not sore (0), 2 to 3 a bit (1), 4 to 5 still sore (2). */
export const sorenessToLevel = (s: Score): Level => (s === 1 ? 0 : s <= 3 ? 1 : 2);

/** The lifter's check-in for today's local day, if any. */
export const todayCheckin = (checkins: readonly Checkin[], now = new Date()): Checkin | undefined => checkins.find((c) => c.day === localDay(now));

/** The morning card and the soreness questions are offered from 04:00 local. */
export const WAKING_HOUR = 4;

/**
 * Whether the morning card should ask today: from 04:00 until a check-in exists, a workout has
 * started today, or the lifter dismissed it (`dismissedDay` is the local day they did).
 */
export function checkinDue(checkins: readonly Checkin[], workouts: readonly Workout[], now: Date, dismissedDay: string | null): boolean {
  const today = localDay(now);
  if (now.getHours() < WAKING_HOUR || dismissedDay === today || todayCheckin(checkins, now)) return false;
  return !workouts.some((w) => localDay(new Date(w.startedAt)) === today);
}

/** One line for the compact row: "Stress 2 · Fatigue 3 · Sore: legs 3, back 2 · Slept 6.5 h". */
export function checkinSummary(c: Checkin): string {
  const sore = MUSCLES.filter((m) => c.soreness[m] !== undefined).map((m) => `${MUSCLE_LABEL[m].toLowerCase()} ${c.soreness[m]}`);
  return [
    c.stress !== undefined && `Stress ${c.stress}`,
    c.fatigue !== undefined && `Fatigue ${c.fatigue}`,
    sore.length > 0 && `Sore: ${sore.join(", ")}`,
    c.sleepH !== undefined && `Slept ${c.sleepH} h`,
  ]
    .filter(Boolean)
    .join(" · ");
}
