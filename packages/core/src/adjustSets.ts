import { musclesOf, type Muscle } from "./muscles";
import type { PlanExercise, PlanSession } from "./plan";
import { isWorkSet } from "./setKind";

// Edits to a copy of a plan's sessions for the weekly adjustments: add or remove one hard set at a
// time on the exercise that fits best. Every function here mutates the sessions it is given.

/** No exercise grows past this many hard sets in a session from an adjustment. */
export const MAX_SETS_PER_EXERCISE = 6;

export const cloneSessions = (sessions: readonly PlanSession[]): PlanSession[] => JSON.parse(JSON.stringify(sessions));

/** Whether an adjustment may change this exercise, which sits at `index` in its session. */
export type Allowed = (exercise: PlanExercise, index: number) => boolean;

const workCount = (e: PlanExercise) => e.sets.filter(isWorkSet).length;
const lastWork = (e: PlanExercise) => e.sets.map(isWorkSet).lastIndexOf(true);

const candidates = (sessions: readonly PlanSession[], muscle: Muscle, allowed: Allowed) =>
  sessions.flatMap((s) => s.exercises.filter((e, i) => allowed(e, i) && musclesOf(e.exerciseId).includes(muscle)));

function pushCopy(e: PlanExercise) {
  const at = lastWork(e);
  const { kind: _kind, ...copy } = e.sets[at]!;
  e.sets.splice(at + 1, 0, copy);
}

/** Adds a hard set (a copy of the last one, as a normal set) to the muscle's exercise with the fewest; false when none can take one. */
export function addSet(sessions: PlanSession[], muscle: Muscle, allowed: Allowed): boolean {
  const target = candidates(sessions, muscle, allowed)
    .filter((e) => workCount(e) >= 1 && workCount(e) < MAX_SETS_PER_EXERCISE)
    .sort((a, b) => workCount(a) - workCount(b))[0];
  if (!target) return false;
  pushCopy(target);
  return true;
}

/** Removes the last hard set of the muscle's exercise with the most, never leaving one with fewer than a single set; false when none can give one. */
export function removeSet(sessions: PlanSession[], muscle: Muscle, allowed: Allowed): boolean {
  const target = candidates(sessions, muscle, allowed)
    .filter((e) => workCount(e) >= 2)
    .sort((a, b) => workCount(b) - workCount(a))[0];
  if (!target) return false;
  target.sets.splice(lastWork(target), 1);
  return true;
}

/** Cuts every allowed exercise to half its hard sets, rounded up, for a deload week; returns how many exercises changed. */
export function halveSets(sessions: PlanSession[], allowed: Allowed): number {
  let changed = 0;
  for (const s of sessions) {
    s.exercises.forEach((e, i) => {
      if (!allowed(e, i)) return;
      let drop = workCount(e) - Math.ceil(workCount(e) / 2);
      if (drop <= 0) return;
      changed++;
      while (drop-- > 0) e.sets.splice(lastWork(e), 1);
    });
  }
  return changed;
}

/**
 * Adds hard sets (copies of the last one) until each exercise has as many as in `before`. Exercises
 * match by session id and by occurrence among the session's exercises with the same id; ones not in
 * `before` are left alone.
 */
export function restoreSets(sessions: PlanSession[], before: readonly PlanSession[]): void {
  for (const s of sessions) {
    const was = before.find((b) => b.id === s.id);
    const seen = new Map<string, number>();
    for (const e of s.exercises) {
      const nth = seen.get(e.exerciseId) ?? 0;
      seen.set(e.exerciseId, nth + 1);
      const target = was?.exercises.filter((x) => x.exerciseId === e.exerciseId)[nth];
      if (!target || workCount(e) < 1) continue;
      for (let n = workCount(target) - workCount(e); n > 0; n--) pushCopy(e);
    }
  }
}
