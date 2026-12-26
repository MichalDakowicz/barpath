import type { LoggedSet } from "./pr";
import type { Accent } from "./theme";

export interface Exercise {
  id: string;
  name: string;
  /** Word that goes on the sticker in "Time to squat." */
  short: string;
  accent: Accent;
  /** Loaded on a barbell: plate math and warm-ups apply. */
  barbell: boolean;
  /** Default rest after a set, in seconds. */
  rest: number;
  /** From the library; absent on the starter list. */
  muscles?: string[];
  equipment?: string | null;
  pattern?: string | null;
}

/** The six main lifts: always available, with pictograms, before the library loads or offline. */
export const EXERCISES: Exercise[] = [
  { id: "squat", name: "Back squat", short: "squat", accent: "red", rest: 180, barbell: true },
  { id: "bench", name: "Bench press", short: "bench", accent: "blue", rest: 180, barbell: true },
  { id: "deadlift", name: "Deadlift", short: "deadlift", accent: "yellow", rest: 180, barbell: true },
  { id: "ohp", name: "Overhead press", short: "press", accent: "green", rest: 150, barbell: true },
  { id: "row", name: "Barbell row", short: "row", accent: "orange", rest: 120, barbell: true },
  { id: "pullup", name: "Weighted pull-up", short: "pull-ups", accent: "pink", rest: 120, barbell: false },
];

// The library (free-exercise-db in Postgres) is loaded by each app and registered here, so every
// lookup by id works the same for starter and library exercises.
const library = new Map<string, Exercise>();

export function setLibrary(list: readonly Exercise[]) {
  library.clear();
  for (const e of list) if (!EXERCISES.some((x) => x.id === e.id)) library.set(e.id, e);
}

export const exerciseById = (id: string): Exercise | undefined => EXERCISES.find((e) => e.id === id) ?? library.get(id);

export type ExerciseLookup = (id: string) => Exercise | undefined;

/** `exerciseById` over a list of its own. The Edge Functions serve many lifters at once, so they must never use `setLibrary`. */
export function exerciseLookup(list: readonly Exercise[]): ExerciseLookup {
  const own = new Map([...list, ...EXERCISES].map((e) => [e.id, e]));
  return (id) => own.get(id);
}

/** Starters first, then the library by name. */
export const allExercises = (): Exercise[] => [...EXERCISES, ...[...library.values()].sort((a, b) => a.name.localeCompare(b.name))];

/** Lifts that have sets (skipped ones don't count), starters first. */
export function liftsIn(sets: readonly LoggedSet[]): Exercise[] {
  const ids = new Set(sets.filter((s) => !s.skipped).map((s) => s.exerciseId));
  return allExercises().filter((e) => ids.has(e.id));
}

/** Name search: every word must match; names starting with the query rank first, then shorter names. */
export function searchExercises(query: string, limit = 20): Exercise[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const q = words.join(" ");
  return allExercises()
    .filter((e) => words.every((w) => e.name.toLowerCase().includes(w)))
    .map((e) => ({ e, rank: (e.name.toLowerCase().startsWith(q) ? 0 : 2) - (EXERCISES.includes(e) ? 1 : 0) }))
    .sort((a, b) => a.rank - b.rank || a.e.name.length - b.e.name.length)
    .slice(0, limit)
    .map((x) => x.e);
}

/** `exercise` as Supabase returns it (instructions and images are loaded on demand). */
export interface ExerciseRow {
  id: string;
  name: string;
  short_name: string;
  accent: Accent;
  equipment: string | null;
  primary_muscles: string[];
  movement_pattern: string | null;
  is_compound: boolean;
}

export const EXERCISE_COLUMNS = "id, name, short_name, accent, equipment, primary_muscles, movement_pattern, is_compound";

export const exerciseFromRow = (r: ExerciseRow): Exercise => ({
  id: r.id,
  name: r.name,
  short: r.short_name,
  accent: r.accent,
  barbell: r.equipment === "barbell",
  rest: r.is_compound ? 150 : 90,
  muscles: r.primary_muscles,
  equipment: r.equipment,
  pattern: r.movement_pattern,
});

export const MAIN_LIFTS = ["squat", "bench", "deadlift", "ohp"];

/** Main lift trained longest ago (or never) is the one to nudge the user toward. */
export function nextLift(sets: LoggedSet[]): { ex: Exercise; last: LoggedSet | null } {
  let pick: { ex: Exercise; last: LoggedSet } | null = null;
  for (const id of MAIN_LIFTS) {
    const ex = exerciseById(id)!;
    const last = [...sets].reverse().find((s) => s.exerciseId === id) ?? null;
    if (!last) return { ex, last };
    if (!pick || last.at < pick.last.at) pick = { ex, last };
  }
  return pick ?? { ex: EXERCISES[0]!, last: null };
}
