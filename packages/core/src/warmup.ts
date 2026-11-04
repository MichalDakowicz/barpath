import type { PlanExercise, PlanSet } from "./plan";
import { roundToPlates, type PlateStock } from "./plates";

// Warm-up sets toward a working weight: the empty bar, then a ramp of fewer reps as the
// weight climbs, each rounded down to what the plates can load.

const RAMP: [share: number, reps: number][] = [
  [0, 10],
  [0.4, 5],
  [0.6, 3],
  [0.8, 2],
];

export function warmupSets(work: number, bar: number, stock?: readonly PlateStock[]): PlanSet[] {
  const out: PlanSet[] = [];
  for (const [share, reps] of RAMP) {
    const weight = share === 0 ? bar : roundToPlates(work * share, bar, stock);
    const last = out[out.length - 1]?.weight ?? -1;
    if (weight >= work || weight <= last) continue;
    out.push({ reps, weight, kind: "warmup" });
  }
  return out;
}

/** Put warm-up sets in front of an exercise's sets, replacing any planned warm-ups. */
export const withWarmups = (e: PlanExercise, warmups: PlanSet[]): PlanExercise => ({ ...e, sets: [...warmups, ...e.sets.filter((s) => s.kind !== "warmup")] });
