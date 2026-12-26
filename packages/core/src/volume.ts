import type { ExerciseLookup } from "./exercises";
import { musclesOf, type Muscle } from "./muscles";
import type { PlanSession } from "./plan";
import type { LoggedSet } from "./pr";
import { isWorkSet } from "./setKind";

// Hard sets per muscle group (coach/calc.ts weeklyVolume counts raw library muscles instead).

type Counts = Partial<Record<Muscle, number>>;

const add = (counts: Counts, exerciseId: string, n: number, lookup?: ExerciseLookup) => {
  for (const m of musclesOf(exerciseId, lookup)) counts[m] = (counts[m] ?? 0) + n;
};

/** Hard sets in the sessions, per muscle group: each session is done once a week. */
export function plannedVolume(sessions: readonly PlanSession[], lookup?: ExerciseLookup): Counts {
  const counts: Counts = {};
  for (const s of sessions) for (const e of s.exercises) add(counts, e.exerciseId, e.sets.filter(isWorkSet).length, lookup);
  return counts;
}

/** Hard sets logged between two ISO timestamps, per muscle group. */
export function loggedVolume(sets: readonly LoggedSet[], from: string, to: string, lookup: ExerciseLookup): Counts {
  const counts: Counts = {};
  for (const s of sets) if (s.at >= from && s.at < to && isWorkSet(s)) add(counts, s.exerciseId, 1, lookup);
  return counts;
}
