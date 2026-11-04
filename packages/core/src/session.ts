import type { LoggedSet } from "./pr";

// Prefill for the set screen: follow the last session set by set until today's sets stop
// matching it, then repeat what was just done.

const dayOf = (s: LoggedSet) => s.at.slice(0, 10);

/** Sets of one exercise done on a day, in the order done. */
export function sessionSets<S extends LoggedSet>(sets: S[], exerciseId: string, day: string): S[] {
  return sets.filter((s) => s.exerciseId === exerciseId && dayOf(s) === day).sort((a, b) => a.at.localeCompare(b.at));
}

/** The most recent earlier day this exercise was trained, set by set. Empty if never. */
export function lastSession<S extends LoggedSet>(sets: S[], exerciseId: string, today: string): S[] {
  let day: string | null = null;
  for (const s of sets) {
    const d = dayOf(s);
    if (s.exerciseId === exerciseId && d < today && (day === null || d > day)) day = d;
  }
  return day === null ? [] : sessionSets(sets, exerciseId, day);
}

export interface Prefill {
  weight: number;
  reps: number;
  /** Where the numbers came from: the last session, today's previous set, or nothing logged yet. */
  source: "last" | "today" | "new";
}

const same = (a: LoggedSet, b: LoggedSet) => a.weight === b.weight && a.reps === b.reps;

/** The next set to suggest. A lift never logged starts at the empty bar for 5. */
export function prefillSet(sets: LoggedSet[], exerciseId: string, today: string, bar: number): Prefill {
  const done = sessionSets(sets, exerciseId, today);
  const last = lastSession(sets, exerciseId, today);
  const onTrack = done.every((s, i) => last[i] && same(s, last[i]));
  const next = onTrack ? last[done.length] : undefined;
  if (next) return { weight: next.weight, reps: next.reps, source: "last" };
  const prev = done[done.length - 1];
  if (prev) return { weight: prev.weight, reps: prev.reps, source: "today" };
  return { weight: bar, reps: 5, source: "new" };
}
