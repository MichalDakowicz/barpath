import { e1rm } from "./e1rm";
import { isWorkSet, type SetKind } from "./setKind";

export interface LoggedSet {
  exerciseId: string;
  weight: number;
  reps: number;
  rpe?: number;
  at: string;
  /** Omitted for normal sets. */
  kind?: SetKind;
  /** The workout it was logged in; omitted for a lift logged on its own as a PR. */
  workoutId?: string;
  /** Lifter's bodyweight that day, kg. */
  bodyweight?: number;
  /** Link to a video of the lift; nothing is stored but the link. */
  videoUrl?: string;
  /** Plates loaded per side, heaviest first. */
  plates?: number[];
  /** What the plan asked for, when logged in a workout. */
  target?: SetTarget;
  /** Planned but not done: logged with the planned numbers, kept out of records and volume. */
  skipped?: boolean;
}

export interface SetTarget {
  weight?: number;
  reps?: number;
  rir?: number;
}

export type PrKind = "1rm" | "e1rm" | "rep";

export interface PrHit {
  kind: PrKind;
  value: number;
  previous: number | null;
  reps?: number;
}

/** Best weight lifted for each exact rep count, 1..maxReps. */
export function repMaxes(sets: LoggedSet[], maxReps = 12): Map<number, number> {
  const best = new Map<number, number>();
  for (const s of sets) {
    if (s.reps < 1 || s.reps > maxReps || !isWorkSet(s)) continue;
    const cur = best.get(s.reps);
    if (cur === undefined || s.weight > cur) best.set(s.reps, s.weight);
  }
  return best;
}

/** e1RM only counts sets of 10 reps or fewer; higher-rep estimates are too noisy. */
export function bestE1rm(sets: LoggedSet[]): number | null {
  let best: number | null = null;
  for (const s of sets) {
    if (s.reps > 10 || !isWorkSet(s)) continue;
    const v = e1rm(s.weight, s.reps, s.rpe);
    if (best === null || v > best) best = v;
  }
  return best;
}

/** Which records a new set breaks, compared with prior sets of the same exercise. */
export function detectPrs(history: LoggedSet[], set: LoggedSet): PrHit[] {
  if (!isWorkSet(set)) return [];
  const prior = history.filter((s) => s.exerciseId === set.exerciseId);
  const hits: PrHit[] = [];

  if (set.reps === 1) {
    const prevSingle = repMaxes(prior).get(1) ?? null;
    if (prevSingle === null || set.weight > prevSingle) {
      hits.push({ kind: "1rm", value: set.weight, previous: prevSingle });
    }
  } else if (set.reps <= 12) {
    const prev = repMaxes(prior).get(set.reps) ?? null;
    if (prev === null || set.weight > prev) {
      hits.push({ kind: "rep", value: set.weight, previous: prev, reps: set.reps });
    }
  }

  if (set.reps <= 10) {
    const prev = bestE1rm(prior);
    const v = e1rm(set.weight, set.reps, set.rpe);
    if (prev === null || v > prev) hits.push({ kind: "e1rm", value: v, previous: prev });
  }

  return hits;
}

/**
 * Records a set holds over the sets before it. In a workout, a lift's first set at a rep count
 * has nothing to beat, so it's not one. A lift logged on its own is a PR by intent: its first
 * mark at a rep count is a record too.
 */
export const setRecords = (history: LoggedSet[], set: LoggedSet) =>
  detectPrs(history, set).filter((h) => h.previous !== null || set.workoutId === undefined);
