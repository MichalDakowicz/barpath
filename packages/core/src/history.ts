import { kg } from "./format";
import type { Workout } from "./plan";
import { volumeOf } from "./progress";
import type { StoredSet } from "./sync";

export interface WorkoutSummary {
  /** Sets done, skipped ones excluded. */
  sets: number;
  skipped: number;
  volume: number;
  /** Minutes from start to end; undefined while the workout is still open. */
  minutes?: number;
}

export interface HistoryExercise {
  exerciseId: string;
  /** All sets in the order done, skipped ones included. */
  sets: StoredSet[];
  done: StoredSet[];
  skipped: StoredSet[];
}

export type HistoryEntry =
  | { kind: "workout"; workout: Workout; at: string; exercises: HistoryExercise[]; sets: StoredSet[]; summary: WorkoutSummary }
  | { kind: "single"; at: string; set: StoredSet };

export function workoutSummary(workout: Workout, sets: readonly StoredSet[]): WorkoutSummary {
  const skipped = sets.filter((s) => s.skipped).length;
  const span = workout.endedAt ? new Date(workout.endedAt).getTime() - new Date(workout.startedAt).getTime() : NaN;
  return { sets: sets.length - skipped, skipped, volume: volumeOf(sets), minutes: Number.isFinite(span) ? Math.max(0, Math.round(span / 60000)) : undefined };
}

/**
 * Workouts (with their sets, exercises in the order first done) and sets logged on their own,
 * newest first. A set whose workout isn't known counts as logged on its own.
 */
export function historyEntries(sets: readonly StoredSet[], workouts: readonly Workout[]): HistoryEntry[] {
  const known = new Map(workouts.map((w) => [w.id, w]));
  const grouped = new Map<string, StoredSet[]>();
  const entries: HistoryEntry[] = [];
  for (const s of [...sets].sort((a, b) => a.at.localeCompare(b.at))) {
    const w = s.workoutId ? known.get(s.workoutId) : undefined;
    if (w) grouped.set(w.id, [...(grouped.get(w.id) ?? []), s]);
    else entries.push({ kind: "single", at: s.at, set: s });
  }
  for (const [id, list] of grouped) {
    const workout = known.get(id)!;
    const exercises: HistoryExercise[] = [];
    for (const s of list) {
      let ex = exercises.find((e) => e.exerciseId === s.exerciseId);
      if (!ex) exercises.push((ex = { exerciseId: s.exerciseId, sets: [], done: [], skipped: [] }));
      ex.sets.push(s);
      (s.skipped ? ex.skipped : ex.done).push(s);
    }
    entries.push({ kind: "workout", workout, at: workout.startedAt, exercises, sets: list, summary: workoutSummary(workout, list) });
  }
  return entries.sort((a, b) => b.at.localeCompare(a.at));
}

/** "52 min", "1 h 05 min". */
export function durationLabel(minutes: number): string {
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/** "5 sets · 2,350 kg · 52 min · 1 skipped". */
export function workoutSummaryText(s: WorkoutSummary): string {
  return [`${s.sets} set${s.sets === 1 ? "" : "s"}`, `${kg(s.volume)} kg`, s.minutes !== undefined && durationLabel(s.minutes), s.skipped > 0 && `${s.skipped} skipped`].filter(Boolean).join(" · ");
}

/** Exercises with a logged set, and the ids of those where every set was skipped. */
export function splitSkipped(exercises: readonly HistoryExercise[]): { logged: HistoryExercise[]; skippedOnly: string[] } {
  return { logged: exercises.filter((e) => e.done.length > 0), skippedOnly: exercises.filter((e) => e.done.length === 0).map((e) => e.exerciseId) };
}

/** Sets that count: skipped ones excluded. */
export const doneCount = (sets: readonly StoredSet[]) => sets.filter((s) => !s.skipped).length;
