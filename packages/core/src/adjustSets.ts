import { musclesOf, type Muscle } from "./muscles";
import type { PlanExercise, PlanSession } from "./plan";
import { isWorkSet } from "./setKind";

// Edits to a copy of a plan's sessions for the weekly adjustments: add or remove one hard set at a
// time on the exercise that fits best. Every function here mutates the sessions it is given.

/** No exercise grows past this many hard sets in a session from an adjustment. */
export const MAX_SETS_PER_EXERCISE = 6;

export const cloneSessions = (sessions: readonly PlanSession[]): PlanSession[] => JSON.parse(JSON.stringify(sessions));

export type Allowed = (exerciseId: string) => boolean;

const workCount = (e: PlanExercise) => e.sets.filter(isWorkSet).length;
const lastWork = (e: PlanExercise) => e.sets.map(isWorkSet).lastIndexOf(true);

const candidates = (sessions: readonly PlanSession[], muscle: Muscle, allowed: Allowed) =>
  sessions.flatMap((s) => s.exercises.filter((e) => allowed(e.exerciseId) && musclesOf(e.exerciseId).includes(muscle)));

/** Adds a hard set (a copy of the last one, as a normal set) to the muscle's exercise with the fewest; false when none can take one. */
export function addSet(sessions: PlanSession[], muscle: Muscle, allowed: Allowed): boolean {
  const target = candidates(sessions, muscle, allowed)
    .filter((e) => workCount(e) >= 1 && workCount(e) < MAX_SETS_PER_EXERCISE)
    .sort((a, b) => workCount(a) - workCount(b))[0];
  if (!target) return false;
  const at = lastWork(target);
  const { kind: _kind, ...copy } = target.sets[at]!;
  target.sets.splice(at + 1, 0, copy);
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
  for (const e of sessions.flatMap((s) => s.exercises)) {
    if (!allowed(e.exerciseId)) continue;
    let drop = workCount(e) - Math.ceil(workCount(e) / 2);
    if (drop <= 0) continue;
    changed++;
    while (drop-- > 0) e.sets.splice(lastWork(e), 1);
  }
  return changed;
}

/** Adds hard sets (copies of the last one) until each exercise has as many as in `before`; exercises not in `before` are left alone. */
export function restoreSets(sessions: PlanSession[], before: readonly PlanSession[]): void {
  for (const s of sessions) {
    const was = before.find((b) => b.id === s.id);
    for (const e of s.exercises) {
      const target = was?.exercises.find((x) => x.exerciseId === e.exerciseId);
      if (!target || workCount(e) < 1) continue;
      for (let n = workCount(target) - workCount(e); n > 0; n--) {
        const at = lastWork(e);
        const { kind: _kind, ...copy } = e.sets[at]!;
        e.sets.splice(at + 1, 0, copy);
      }
    }
  }
}
