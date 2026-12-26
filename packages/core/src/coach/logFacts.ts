import type { ExerciseLookup } from "../exercises";
import { kg } from "../format";
import { landmarksFor, type LandmarkOverride, type Landmarks } from "../landmarks";
import { groupCovers, MUSCLES, type Muscle } from "../muscles";
import type { LoggedSet } from "../pr";
import type { EffortScale, Experience } from "../profile";
import { isWorkSet } from "../setKind";
import { loggedVolume, plannedVolume } from "../volume";
import { effortText, targetText } from "../workout";
import { runsOf } from "./diff";
import type { Coming } from "./planFacts";

// The log as the coach reads it: sets counted, effort compared, a week's sets beside the range that works. What a
// small model had to count or compare itself, it got wrong. Dates stay YYYY-MM-DD here.

const DAY_MS = 864e5;
const tenth = (n: number) => Math.round(n * 10) / 10;

const setSaid = (s: LoggedSet, scale: EffortScale) => {
  const target = targetText(s, scale);
  return `${s.reps}${s.weight ? ` at ${kg(s.weight)} kg` : ""}${s.rpe === undefined ? "" : `, ${effortText(s.rpe, scale)}`}${s.kind && s.kind !== "normal" ? ` (${s.kind})` : ""}${s.skipped ? " (skipped)" : ""}${target ? `, ${target}` : ""}`;
};

const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;

/** For the last sets done twice at the same weight and reps: the effort both times, and which was easier. */
function effortCompared(days: readonly { day: string; sets: readonly LoggedSet[] }[], scale: EffortScale): string[] {
  const seen = new Map<string, { day: string; rpe: number }[]>();
  for (const { day, sets } of days) {
    const rpes = new Map<string, number[]>();
    for (const s of sets) {
      if (!isWorkSet(s) || s.rpe === undefined) continue;
      const what = `${s.weight ? `${kg(s.weight)} kg` : "no added weight"} for ${s.reps}`;
      rpes.set(what, [...(rpes.get(what) ?? []), s.rpe]);
    }
    for (const [what, list] of rpes) seen.set(what, [...(seen.get(what) ?? []), { day, rpe: tenth(mean(list)) }]);
  }
  const text = (rpe: number) => effortText(rpe, scale).replace(/\d+\.\d{2,}/, (n) => String(tenth(Number(n))));
  return [...seen].flatMap(([what, [now, before]]) =>
    before ? [`${what}: ${text(now!.rpe)} on ${now!.day}, ${text(before.rpe)} on ${before.day}, ${now!.rpe === before.rpe ? "the same effort" : now!.rpe < before.rpe ? "easier now" : "harder now"}`] : []).slice(0, 3);
}

/**
 * Logged sets by exercise and day, newest first, equal ones counted. `sets` come newest first; `cut`: older ones were
 * left out, so the oldest day can be missing some and is dropped. `compare`: with the effort of repeated sets.
 */
export function historyFacts(sets: readonly LoggedSet[], o: { dayOf: (at: string) => string; scale: EffortScale; cut: boolean; compare: boolean }) {
  const lifts = new Map<string, { day: string; sets: LoggedSet[] }[]>();
  const oldest = sets.length ? o.dayOf(sets.at(-1)!.at) : "";
  const whole = o.cut && sets.some((s) => o.dayOf(s.at) !== oldest) ? sets.filter((s) => o.dayOf(s.at) !== oldest) : sets;
  for (const s of whole) {
    const day = o.dayOf(s.at);
    const days = lifts.get(s.exerciseId) ?? [];
    lifts.set(s.exerciseId, days);
    if (days.at(-1)?.day !== day) days.push({ day, sets: [] });
    days.at(-1)!.sets.unshift(s);
  }
  return [...lifts].map(([exercise_id, days]) => {
    const compared = o.compare ? effortCompared(days, o.scale) : [];
    return {
      exercise_id,
      done: days.map((d) => `${d.day}: ${runsOf(d.sets, (s) => setSaid(s, o.scale)).map((r) => `${r.n} ${r.n === 1 ? "set" : "sets"} of ${r.text}`).join("; ")}`),
      ...(compared.length && { same_weight_and_reps: compared }),
    };
  });
}

export interface WeekInput {
  sets: readonly LoggedSet[];
  /** Days to look back. */
  days: number;
  experience: Experience | null;
  landmarks: readonly LandmarkOverride[];
  now: Date;
  lookup: ExerciseLookup;
}

/** Hard sets per muscle over the last days, what that is a week, and the range that works. The picture and the coach both count here. */
export function weekCounted(a: WeekInput) {
  // Someone who started two weeks ago did not train too little for a month.
  const trained = Math.ceil((a.now.getTime() - Math.min(...a.sets.map((s) => Date.parse(s.at)))) / DAY_MS);
  const days = Math.max(Math.min(7, a.days), Math.min(a.days, trained));
  const done = loggedVolume(a.sets, new Date(a.now.getTime() - days * DAY_MS).toISOString(), a.now.toISOString(), a.lookup);
  const marks = landmarksFor(a.experience, a.landmarks);
  return { days, muscles: MUSCLES.map((muscle) => ({ muscle, sets: done[muscle] ?? 0, a_week: tenth(((done[muscle] ?? 0) / days) * 7), ...marks[muscle] })) };
}

/** Hard sets a week the plan gives each muscle, in its coming round. */
export function weekPlanned(coming: readonly Coming[], trainingDays: readonly number[], lookup: ExerciseLookup): Partial<Record<Muscle, number>> {
  const round = plannedVolume(coming.map((c) => c.session), lookup);
  // Three sessions over four days come round faster than once a week.
  const times = trainingDays.length && coming.length ? trainingDays.length / coming.length : 1;
  return Object.fromEntries(Object.entries(round).map(([m, n]) => [m, tenth(n * times)]));
}

/** "chest 10 (range 6 to 18), back 14 (range 6 to 20)". */
export const weekSaid = (planned: Partial<Record<Muscle, number>>, marks: Record<Muscle, Landmarks>): string =>
  MUSCLES.map((m) => `${m} ${planned[m] ?? 0} (range ${marks[m].mev} to ${marks[m].mrv})`).join(", ");

/** The plan beside the log: its sets a week, the days it was trained so far and the day of its next session. */
export interface PlanBeside {
  sets: Partial<Record<Muscle, number>>;
  trained: readonly string[];
  next: string | null;
  today: string;
}

/** What to say after the plan's sets a week while it was not trained for all of the last `days`; empty once it was. */
function planSince(plan: PlanBeside, days: number): string {
  const first = [...plan.trained].sort()[0];
  if (!first) return plan.next ? `, starting ${plan.next}` : ", not started yet";
  return Date.parse(plan.today) - Date.parse(first) >= Math.max(7, days) * DAY_MS ? "" : `, only since ${first}`;
}

/** What weekly_volume tells the coach. `plan` is null without one. */
export function weekFacts(a: WeekInput, plan: PlanBeside | null) {
  const { days, muscles } = weekCounted(a);
  const planned = plan?.sets;
  // Sets from before the plan are not short of it.
  const since = plan && planSince(plan, days);
  const shown = muscles.filter((m) => m.sets || planned?.[m.muscle]);
  const covers = (m: Muscle) => groupCovers(m).join(", ");
  return {
    days,
    groups: shown.map((m) => ({
      group: m.muscle,
      ...(covers(m.muscle) !== m.muscle && { covers: covers(m.muscle) }),
      sets: m.sets,
      ...(days !== 7 && { a_week: m.a_week }),
      range_a_week: `${m.mev} to ${m.mrv}`,
      logged_is: m.a_week < m.mev ? "below the range" : m.a_week > m.mrv ? "above the range" : "in the range",
      ...(planned && { plan_a_week: since ? `${planned[m.muscle] ?? 0} a week${since}` : (planned[m.muscle] ?? 0) }),
    })),
    no_sets: muscles.filter((m) => !shown.includes(m)).map((m) => m.muscle).join(", "),
  };
}
