import { type BlockKind, cyclePosition } from "./blocks";
import { e1rm, loadFor } from "./e1rm";
import { exerciseById, type ExerciseLookup } from "./exercises";
import { roundToPlates, STANDARD_PLATES, type PlateStock } from "./plates";
import type { Plan, PlanExercise, PlanSession, PlanSet, Workout } from "./plan";
import { bestE1rm } from "./pr";
import { isWorkSet } from "./setKind";
import type { StoredSet } from "./sync";
import { previousSets } from "./workout";

// What a week of the cycle asks for. The plan's sessions are the weekly template; nothing here is stored.

/** Rounds a load for an exercise to what can be loaded. */
export type Round = (exerciseId: string, kg: number) => number;
const nearest: Round = (_id, kg) => Math.round(kg / 2.5) * 2.5;

/** Barbell lifts snap to what the bar and plates can build; everything else to 2.5 kg. */
export const plateRound =
  (bar = 20, stock: readonly PlateStock[] = STANDARD_PLATES, lookup: ExerciseLookup = exerciseById): Round =>
  (id, kg) =>
    lookup(id)?.barbell ? roundToPlates(kg, bar, stock) : nearest(id, kg);

/** The top work set of an exercise the last time it was done. */
export interface LastLift {
  weight: number;
  reps: number;
  rir?: number;
}

export interface Lookups {
  /** Template sets without a weight take it from here when their week changes the reps or effort. */
  last?: (exerciseId: string) => LastLift | undefined;
  /** The lifter's best recent e1RM; the test week's max day builds on it. */
  e1rm?: (exerciseId: string) => number | undefined;
}

export interface PrescribeOptions extends Lookups {
  round?: Round;
}

const RECENT_DAYS = 90;

/** `last` and `e1rm` for `prescribe`, read from the logged sets. */
export function liftLookups(sets: readonly StoredSet[], now = Date.now()): Required<Lookups> {
  const since = new Date(now - RECENT_DAYS * 86_400_000).toISOString();
  return {
    last(exerciseId) {
      const top = previousSets(sets.filter(isWorkSet), exerciseId, "")
        .reduce<StoredSet | undefined>((best, s) => (!best || s.weight > best.weight ? s : best), undefined);
      return top && top.weight > 0 ? { weight: top.weight, reps: top.reps, ...(top.rpe !== undefined && { rir: 10 - top.rpe }) } : undefined;
    },
    e1rm: (exerciseId) => bestE1rm(sets.filter((s) => s.exerciseId === exerciseId && s.at >= since)) ?? undefined,
  };
}

const isNormal = (s: PlanSet) => s.kind === undefined || s.kind === "normal";
const hasLoad = (s: PlanSet) => s.weight !== undefined && s.weight > 0;
const baseRir = (s: PlanSet) => s.rir ?? 2;
const countNormal = (e: PlanExercise) => e.sets.filter(isNormal).length;
/** Cut RIR by `by`, but not below 1 (a set that already starts below that stays put). */
const lowerRir = (base: number, by: number) => Math.max(Math.min(base, 1), base - by);
/** One set fewer, but never under 2 (a single set stays single). */
const trim = (n: number) => (n < 2 ? n : Math.max(2, n - 1));
const impliedE1rm = (l: LastLift) => e1rm(l.weight, l.reps, l.rir === undefined ? undefined : 10 - l.rir);

interface Ctx extends Lookups {
  round: Round;
}

/** The same set at new reps and RIR: the load follows from the e1RM the template (or, with no weight, the last session) implies. */
function reload(s: PlanSet, reps: number, rir: number, id: string, c: Ctx): PlanSet {
  const unchanged = reps === s.reps && rir === baseRir(s);
  const out: PlanSet = { ...s, reps, rir };
  if (unchanged && s.rir === undefined) delete out.rir;
  if (unchanged) return out;
  if (hasLoad(s)) out.weight = c.round(id, loadFor(e1rm(s.weight!, s.reps, 10 - baseRir(s)), reps, rir));
  else {
    const last = s.weight === undefined ? c.last?.(id) : undefined;
    if (last) out.weight = c.round(id, loadFor(impliedE1rm(last), reps, rir));
  }
  return out;
}

/**
 * Rebuild an exercise's normal sets as `made`, in the place of the template's normal sets;
 * warm-up, drop, failure and cool-down sets keep their positions.
 */
function remake(e: PlanExercise, made: PlanSet[]): PlanExercise {
  const total = countNormal(e);
  const out: PlanSet[] = [];
  let seen = 0;
  for (const s of e.sets) {
    if (!isNormal(s)) out.push(s);
    else {
      if (seen < made.length) out.push(made[seen]!);
      if (++seen === total) out.push(...made.slice(seen));
    }
  }
  return { ...e, sets: out };
}

/** Straight sets: the first `sets` normal sets, each changed. */
const straight = (e: PlanExercise, sets: number, change: (s: PlanSet) => PlanSet) => remake(e, e.sets.filter(isNormal).slice(0, sets).map(change));

function deload(e: PlanExercise, c: Ctx): PlanExercise {
  const n = countNormal(e);
  const last = c.last?.(e.exerciseId);
  return straight(e, Math.max(1, Math.ceil(n / 2)), (s) => {
    // From last time, the template set's load at its own reps and RIR: last time may have been heavy doubles.
    const base = hasLoad(s) ? s.weight! : s.weight === undefined && last ? loadFor(impliedE1rm(last), s.reps, baseRir(s)) : undefined;
    return { ...s, rir: Math.min(10, baseRir(s) + 2), ...(base !== undefined && { weight: c.round(e.exerciseId, base * 0.9) }) };
  });
}

/** Opener, second and PR attempt of a max day, as in the PR attempt plan: about 91%, 98% and 102% of the e1RM. */
const LADDER = [
  { pct: 0.91, rir: 2 },
  { pct: 0.98, rir: 1 },
  { pct: 1.02, rir: 0 },
];

/** The lowest load above `best` that `round` can produce, starting from `first`. */
function above(id: string, best: number, first: number, round: Round): number {
  let w = first;
  for (let x = best + 0.25; w <= best && x < best + 20; x += 0.25) w = round(id, x);
  return w;
}

function maxDay(e: PlanExercise, c: Ctx): PlanExercise {
  const id = e.exerciseId;
  const templated = Math.max(0, ...e.sets.filter((s) => isNormal(s) && hasLoad(s)).map((s) => e1rm(s.weight!, s.reps, 10 - baseRir(s))));
  const best = Math.max(templated, c.e1rm?.(id) ?? 0);
  return remake(
    e,
    LADDER.map(({ pct, rir }): PlanSet => {
      if (best <= 0) return { reps: 1, rir };
      const w = c.round(id, best * pct);
      return { reps: 1, rir, weight: rir === 0 && w <= best ? above(id, best, w, c.round) : w };
    }),
  );
}

/** The test week's max-day lift: the first with a loaded normal set (or a known e1RM), else the first with any normal set. */
export function maxDayLift(session: PlanSession, c: Lookups): number {
  const loaded = session.exercises.findIndex((e) => e.sets.some((s) => isNormal(s) && hasLoad(s)) || (countNormal(e) > 0 && !!c.e1rm?.(e.exerciseId)));
  return loaded >= 0 ? loaded : session.exercises.findIndex((e) => countNormal(e) > 0);
}

/** Deload and test weeks have no room for sets to failure or drop sets. */
const withoutExtras = (e: PlanExercise): PlanExercise => ({ ...e, sets: e.sets.filter((s) => s.kind !== "failure" && s.kind !== "drop") });

/** The session as it is trained in `week` (0-based) of a block of this kind; sets of other kinds are untouched. */
export function prescribe(session: PlanSession, kind: BlockKind, week: number, o: PrescribeOptions = {}): PlanSession {
  if (kind === "accumulation" && week === 0) return session;
  const c: Ctx = { round: o.round ?? nearest, last: o.last, e1rm: o.e1rm };
  const testAt = kind === "test" ? maxDayLift(session, c) : -1;
  const exercises = session.exercises.map((ex, i): PlanExercise => {
    const e = kind === "deload" || kind === "test" ? withoutExtras(ex) : ex;
    const id = e.exerciseId;
    const n = countNormal(e);
    if (!n) return e;
    switch (kind) {
      case "accumulation":
        return straight(e, n, (s) => reload(s, s.reps, lowerRir(baseRir(s), Math.floor(week / 2)), id, c));
      case "intensification":
        return straight(e, trim(n), (s) => reload(s, Math.min(s.reps, Math.max(2, s.reps - 2)), lowerRir(baseRir(s), week >= 1 ? 1 : 0), id, c));
      case "realization":
        return straight(e, trim(n), (s) => reload(s, Math.min(s.reps, 2), 1, id, c));
      case "test":
        return i === testAt ? maxDay(e, c) : deload(e, c);
      case "deload":
        return deload(e, c);
    }
  });
  return { ...session, exercises };
}

/** The session to train next: the plan's template, or that template at the plan's current week of the cycle. */
export function prescribedSession(plan: Plan, session: PlanSession, workouts: readonly Workout[], o: PrescribeOptions & { now?: Date } = {}): PlanSession {
  const at = cyclePosition(plan, workouts, o.now);
  return at ? prescribe(session, at.block.kind, at.week, o) : session;
}
