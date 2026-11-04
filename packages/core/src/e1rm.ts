export type Formula = "epley" | "brzycki";

/** Reps the lifter could have done: logged reps plus reps in reserve (10 - RPE). */
export function effectiveReps(reps: number, rpe?: number): number {
  const rir = rpe === undefined ? 0 : Math.max(0, 10 - rpe);
  return reps + rir;
}

/** Estimated one-rep max. Returns the weight itself for a true single at RPE 10. */
export function e1rm(weight: number, reps: number, rpe?: number, formula: Formula = "epley"): number {
  if (weight <= 0 || reps <= 0) return 0;
  const r = effectiveReps(reps, rpe);
  if (r <= 1) return weight;
  if (formula === "brzycki") return r >= 37 ? weight : (weight * 36) / (37 - r);
  return weight * (1 + r / 30);
}

/** Weight for a target of reps at a given RIR, from an e1RM (inverse Epley). Unrounded. */
export function loadFor(e1rmKg: number, reps: number, rir = 0): number {
  const r = reps + rir;
  return r <= 1 ? e1rmKg : e1rmKg / (1 + r / 30);
}
