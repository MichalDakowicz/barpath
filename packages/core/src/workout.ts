import { kg } from "./format";
import type { Plan, PlanSession, PlanSet, Workout } from "./plan";
import type { LoggedSet, SetTarget } from "./pr";
import type { EffortScale } from "./profile";
import type { SetKind } from "./setKind";
import type { StoredSet } from "./sync";

// A workout in progress: what to prefill in each set row, and effort shown as RPE or RIR.

export function startWorkout(id: string, now: string, plan?: Plan, session?: PlanSession): Workout {
  return {
    id,
    planId: plan?.id,
    sessionId: session?.id,
    name: session?.name ?? "Workout",
    startedAt: now,
    exercises: session ? session.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s })) })) : [],
  };
}

const groupKey = (s: StoredSet) => s.workoutId ?? s.at.slice(0, 10);

/**
 * The sets of an exercise from the last time it was done before this workout. Sets logged
 * without a workout group by day.
 */
export function previousSets<S extends StoredSet>(sets: readonly S[], exerciseId: string, workoutId: string): S[] {
  let last: S | undefined;
  for (const s of sets) {
    if (s.exerciseId === exerciseId && s.workoutId !== workoutId && (!last || s.at > last.at)) last = s;
  }
  if (!last) return [];
  const key = groupKey(last);
  return sets
    .filter((s) => s.exerciseId === exerciseId && s.workoutId !== workoutId && groupKey(s) === key)
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** The last few times an exercise was done before this workout, newest first, sets in order. */
export function recentSessions<S extends StoredSet>(sets: readonly S[], exerciseId: string, workoutId: string, count = 3): { at: string; sets: S[] }[] {
  const groups = new Map<string, S[]>();
  for (const s of [...sets].sort((a, b) => a.at.localeCompare(b.at))) {
    if (s.exerciseId !== exerciseId || s.workoutId === workoutId) continue;
    const key = groupKey(s);
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.values()]
    .map((list) => ({ at: list[0]!.at, sets: list }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, count);
}

export interface SetDraft {
  weight: number;
  reps: number;
  rir?: number;
  kind?: SetKind;
}

/**
 * Prefill for one set row: the plan's target first, then what was lifted earlier in this
 * workout, then the same set last time, then an earlier set's planned weight, then the empty bar.
 */
export function prefillRow(planned: readonly PlanSet[], done: readonly LoggedSet[], previous: readonly LoggedSet[], index: number, bar: number): SetDraft {
  const target = planned[index];
  const prev = previous[index] ?? previous[previous.length - 1];
  // Warm-ups only take after warm-ups, and work sets after work sets.
  const warm = target?.kind === "warmup";
  const alike = (s: { kind?: SetKind }) => (s.kind === "warmup") === warm;
  const lastDone = done.filter(alike).at(-1);
  const earlier = planned.slice(0, index).reverse().find((s) => s.weight !== undefined && alike(s))?.weight;
  return {
    weight: target?.weight ?? lastDone?.weight ?? prev?.weight ?? earlier ?? bar,
    reps: target?.reps ?? lastDone?.reps ?? prev?.reps ?? 5,
    rir: target?.rir,
    kind: target?.kind,
  };
}

/** Sets store RPE; RIR is the same effort counted as reps left (RPE 8 = 2 RIR). */
export const rpeToRir = (rpe: number) => 10 - rpe;
export const rirToRpe = (rir: number) => 10 - rir;

export function effortText(rpe: number, scale: EffortScale): string {
  return scale === "rir" ? `${rpeToRir(rpe)} RIR` : `RPE ${rpe}`;
}

/** "100 × 5" for each set of an exercise the last time it was done, for the PREV column. */
export const previousLabels = (sets: readonly StoredSet[], exerciseId: string, workoutId = "") =>
  previousSets(sets, exerciseId, workoutId).map((s) => (s.skipped ? "skipped" : `${kg(s.weight)} × ${s.reps}`));

/** The plan's target for a set, if it set one. */
export function targetOf(planned: PlanSet | undefined): SetTarget | undefined {
  if (!planned) return undefined;
  const t: SetTarget = {
    ...(planned.weight === undefined ? {} : { weight: planned.weight }),
    reps: planned.reps,
    ...(planned.rir === undefined ? {} : { rir: planned.rir }),
  };
  return t;
}

/** "on target", or what was planned when the set differs: "target 105 × 5 @ 2 RIR". Null without a target. */
export function targetText(set: LoggedSet, scale: EffortScale): string | null {
  const t = set.target;
  if (!t || set.skipped) return null;
  const effort = t.rir === undefined ? undefined : 10 - t.rir;
  const hit = (t.weight === undefined || set.weight >= t.weight) && (t.reps === undefined || set.reps >= t.reps);
  if (hit && (effort === undefined || set.rpe === undefined || set.rpe <= effort)) return "on target";
  const parts = [t.weight === undefined ? "" : kg(t.weight), t.reps === undefined ? "" : String(t.reps)].filter(Boolean).join(" × ");
  return `target ${parts}${effort === undefined ? "" : ` @ ${effortText(effort, scale)}`}`;
}
