import { nextSession, type Plan, type PlanSession, type Workout } from "../plan";

// The days in what the coach reads. Models work weekdays out wrong, so code writes them, as the lifter's own
// clock has them. The server's clock is UTC: a set logged late in the evening can be on another day there.

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_MS = 864e5;
/** Further away than this, only the weekday and the date. */
const NEAR_DAYS = 7;

const clocks = new Map<string, Intl.DateTimeFormat>();
function clock(zone: string): Intl.DateTimeFormat {
  let f = clocks.get(zone);
  // Swedish writes dates the ISO way.
  if (!f) clocks.set(zone, (f = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "medium" })));
  return f;
}

/** The time zone a device sent; UTC when there is none (an older app) or nobody knows it. */
export function zoneOr(zone: unknown): string {
  if (typeof zone !== "string" || !zone || zone.length > 60) return "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return "UTC";
  }
}

/** A moment as the clock on the lifter's wall shows it, written as if that were UTC. */
export const wallTime = (at: string | Date, zone: string): string => (zone === "UTC" ? new Date(at).toISOString() : `${clock(zone).format(new Date(at)).replace(" ", "T")}.000Z`);

/** The lifter's day of a moment, YYYY-MM-DD. */
export const dayIn = (at: string | Date, zone: string): string => wallTime(at, zone).slice(0, 10);

const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
const shifted = (day: string, by: number) => new Date(utc(day) + by * DAY_MS).toISOString().slice(0, 10);
const weekday = (day: string) => new Date(utc(day)).getUTCDay() || 7;

/** "1 Monday": the number is what a plan is saved with. */
export const weekdayText = (n: number): string => `${n} ${WEEKDAYS[n - 1] ?? "?"}`;

/** "Saturday 26 December 2026" for a YYYY-MM-DD. */
export const longDay = (day: string): string => `${WEEKDAYS[weekday(day) - 1]} ${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;

/** Days since the Monday of the first week, so days of one week give the same number. */
const week = (day: string) => utc(day) / DAY_MS - weekday(day);

/** "Thu 24 Dec, 2 days ago" or "Mon 28 Dec, in 2 days (next week)", to be said as it is. Both are YYYY-MM-DD. */
function dayText(day: string, today: string): string {
  const off = Math.round((utc(day) - utc(today)) / DAY_MS);
  const [name, date, month, year] = longDay(day).split(" ") as [string, string, string, string];
  const short = `${name.slice(0, 3)} ${date} ${month.slice(0, 3)}`;
  if (Math.abs(off) > NEAR_DAYS) return year === today.slice(0, 4) ? short : `${short} ${year}`;
  const near = off === 0 ? "today" : off === -1 ? "yesterday" : off === 1 ? "tomorrow" : off < 0 ? `${-off} days ago` : `in ${off} days`;
  const other = Math.sign(week(day) - week(today));
  return `${short}, ${near}${other ? (other > 0 ? " (next week)" : " (last week)") : ""}`;
}

const DATES = /(?<![\w-])\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?))?(?![\w-])/g;

/** Every date in a tool's result, however deep, with its weekday and how far from today it is; a time becomes its day. */
export function withDays<T>(value: T, today: string, zone: string): T {
  const read = (v: unknown): unknown => {
    if (typeof v === "string") return v.replace(DATES, (at) => (Number.isFinite(Date.parse(at)) ? dayText(at.length > 10 ? dayIn(at, zone) : at, today) : at));
    if (Array.isArray(v)) return v.map(read);
    return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, read(x)])) : v;
  };
  return read(value) as T;
}

/**
 * The days the plan's sessions fall on from here, one round of them. A session waits for the next training day,
 * and the day of a finished one is used up. Empty without fixed days. Times are the lifter's wall time.
 */
export function comingSessions(plan: Plan, workouts: readonly Workout[], today: string): { day: string; session: PlanSession }[] {
  const next = nextSession(plan, workouts);
  const out: { day: string; session: PlanSession }[] = [];
  if (!next || !plan.trainingDays.length) return out;
  const from = plan.sessions.indexOf(next);
  const trained = workouts.some((w) => w.planId === plan.id && w.endedAt && w.startedAt.slice(0, 10) === today);
  // Bounded: a plan with days that do not exist has none.
  for (let d = trained ? 1 : 0; out.length < plan.sessions.length && d <= 7 * plan.sessions.length; d++) {
    const day = shifted(today, d);
    if (plan.trainingDays.includes(weekday(day))) out.push({ day, session: plan.sessions[(from + out.length) % plan.sessions.length]! });
  }
  return out;
}
