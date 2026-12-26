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

/** The set behind the best e1RM, the first one on a tie. Only sets of 10 reps or fewer count; higher-rep estimates are too noisy. */
export function bestE1rmSet(sets: readonly LoggedSet[]): { set: LoggedSet; e1rm: number } | null {
  let best: { set: LoggedSet; e1rm: number } | null = null;
  for (const s of sets) {
    if (s.reps > 10 || !isWorkSet(s)) continue;
    const v = e1rm(s.weight, s.reps, s.rpe);
    if (!best || v > best.e1rm || (v === best.e1rm && s.at < best.set.at)) best = { set: s, e1rm: v };
  }
  return best;
}

export const bestE1rm = (sets: readonly LoggedSet[]): number | null => bestE1rmSet(sets)?.e1rm ?? null;

/** The heaviest sets really done, each with more reps than the heavier ones before it; the first one on a tie. */
export function bestSets(sets: readonly LoggedSet[], limit = 2): LoggedSet[] {
  const best: LoggedSet[] = [];
  for (const s of sets.filter(isWorkSet).sort((a, b) => b.weight - a.weight || b.reps - a.reps || a.at.localeCompare(b.at))) {
    if (best.length < limit && s.reps > (best.at(-1)?.reps ?? 0)) best.push(s);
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
export const setRecords = (history: LoggedSet[], set: LoggedSet) => detectPrs(history, set).filter((h) => counts(h, set));

const counts = (h: PrHit, set: LoggedSet) => h.previous !== null || set.workoutId === undefined;

/**
 * The same records as setRecords, kept up to date one set at a time: feed sets in time order
 * and each is checked against running bests instead of the whole history (linear, not quadratic).
 */
export function recordTracker() {
  const reps = new Map<string, Map<number, number>>();
  const est = new Map<string, number>();
  return {
    /** Records this set holds over everything added so far. */
    check(set: LoggedSet): PrHit[] {
      if (!isWorkSet(set)) return [];
      const own = reps.get(set.exerciseId);
      const hits: PrHit[] = [];
      if (set.reps >= 1 && set.reps <= 12) {
        const prev = own?.get(set.reps) ?? null;
        if (prev === null || set.weight > prev) {
          hits.push(set.reps === 1 ? { kind: "1rm", value: set.weight, previous: prev } : { kind: "rep", value: set.weight, previous: prev, reps: set.reps });
        }
      }
      if (set.reps <= 10) {
        const prev = est.get(set.exerciseId) ?? null;
        const v = e1rm(set.weight, set.reps, set.rpe);
        if (prev === null || v > prev) hits.push({ kind: "e1rm", value: v, previous: prev });
      }
      return hits.filter((h) => counts(h, set));
    },
    add(set: LoggedSet) {
      if (!isWorkSet(set)) return;
      if (set.reps >= 1 && set.reps <= 12) {
        const own = reps.get(set.exerciseId) ?? new Map<number, number>();
        if (set.weight > (own.get(set.reps) ?? -Infinity)) own.set(set.reps, set.weight);
        reps.set(set.exerciseId, own);
      }
      if (set.reps <= 10) {
        const v = e1rm(set.weight, set.reps, set.rpe);
        if (v > (est.get(set.exerciseId) ?? -Infinity)) est.set(set.exerciseId, v);
      }
    },
  };
}
