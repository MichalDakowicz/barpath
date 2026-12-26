import { e1rm, loadFor } from "../e1rm";
import { plateMath, STANDARD_PLATES, type PlateStock } from "../plates";
import type { LoggedSet } from "../pr";
import { isWorkSet } from "../setKind";
import type { ExerciseLookup } from "../exercises";
import { primaryMuscles } from "../muscles";

const round = (n: number, step: number) => Math.round(n / step) * step;
const clean = (n: number) => Math.round(n * 100) / 100;

/** e1RM of one set, to 0.1 kg. `rir` is reps in reserve; it is turned into RPE for the formula. */
export function calcE1rm(a: { weight: number; reps: number; rir?: number }): { e1rm: number } {
  const rpe = a.rir === undefined ? undefined : 10 - a.rir;
  return { e1rm: Math.round(e1rm(a.weight, a.reps, rpe) * 10) / 10 };
}

/** Half of the last decimal an e1RM was given with. The tools give one decimal, so a whole number was 0.05 off at most too. */
const roundingError = (e1rmKg: number) => 0.5 * 10 ** -Math.max(1, String(e1rmKg).split(".")[1]?.length ?? 0);

/**
 * Weight for a target of reps at a reps-in-reserve, from an e1RM, rounded down to the plates the
 * lifter has when a bar is given, otherwise to the nearest `step` kg (default 2.5). Rounding down
 * allows for the e1RM being rounded itself: 85 x 5 gives 104.83, and 104.8 has to give the 85 back.
 */
export function calcLoad(a: { e1rm: number; reps: number; rir?: number; step?: number; bar?: number; plates?: readonly PlateStock[] }) {
  if (a.bar !== undefined) {
    const load = plateMath(loadFor(a.e1rm + roundingError(a.e1rm), a.reps, a.rir), a.bar, a.plates ?? STANDARD_PLATES);
    return { weight: load.total, perSide: load.perSide };
  }
  return { weight: clean(round(loadFor(a.e1rm, a.reps, a.rir), a.step ?? 2.5)) };
}

/** Plates per side for a weight, rounded down to what the plates can build. */
export function calcPlates(a: { weight: number; bar?: number; plates?: readonly PlateStock[] }) {
  const load = plateMath(a.weight, a.bar ?? 20, a.plates ?? STANDARD_PLATES);
  return { total: load.total, perSide: load.perSide, exact: load.total === a.weight };
}

export interface MuscleVolume {
  muscle: string;
  /** Hard sets: work sets (no warm-up, cool-down or skipped) in the window. */
  sets: number;
}

/** Hard sets per primary muscle between two ISO timestamps, most-trained first. */
export function weeklyVolume(sets: readonly LoggedSet[], from: string, to: string, lookup: ExerciseLookup): MuscleVolume[] {
  const counts = new Map<string, number>();
  for (const s of sets) {
    if (s.at < from || s.at >= to || !isWorkSet(s)) continue;
    const muscle = primaryMuscles(s.exerciseId, lookup)[0] ?? "unknown";
    counts.set(muscle, (counts.get(muscle) ?? 0) + 1);
  }
  return [...counts].map(([muscle, n]) => ({ muscle, sets: n })).sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle));
}
