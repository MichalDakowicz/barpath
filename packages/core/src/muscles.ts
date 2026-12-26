import { exerciseById, type ExerciseLookup } from "./exercises";
import type { LoggedSet } from "./pr";
import { isWorkSet } from "./setKind";

// Muscle groups for volume and feedback: the library's finer muscles folded into twelve.

export const MUSCLES = ["chest", "back", "shoulders", "biceps", "triceps", "quads", "hamstrings", "glutes", "calves", "abs", "traps", "forearms"] as const;

export type Muscle = (typeof MUSCLES)[number];

/** A feedback row's muscle: a group, or "overall" for the whole session. */
export type FeedbackMuscle = Muscle | "overall";

export const MUSCLE_LABEL: Record<Muscle, string> = {
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  biceps: "Biceps",
  triceps: "Triceps",
  quads: "Quads",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  calves: "Calves",
  abs: "Abs",
  traps: "Traps",
  forearms: "Forearms",
};

export const isMuscle = (v: unknown): v is Muscle => typeof v === "string" && (MUSCLES as readonly string[]).includes(v);

/** The library's `primary_muscles` names (free-exercise-db) and the group each belongs to. */
const LIBRARY_GROUP: Record<string, Muscle> = {
  chest: "chest",
  lats: "back",
  "middle back": "back",
  "lower back": "back",
  shoulders: "shoulders",
  biceps: "biceps",
  triceps: "triceps",
  quadriceps: "quads",
  adductors: "quads",
  hamstrings: "hamstrings",
  glutes: "glutes",
  abductors: "glutes",
  calves: "calves",
  abdominals: "abs",
  traps: "traps",
  neck: "traps",
  forearms: "forearms",
};

/** The library muscles a group stands for. */
export const groupCovers = (group: Muscle): string[] => Object.keys(LIBRARY_GROUP).filter((m) => LIBRARY_GROUP[m] === group);

/** Sets per library muscle added up in the app's groups, each with every library muscle it stands for. */
export function volumeGroups(rows: readonly { muscle: string; sets: number }[]): { group: string; covers: string; sets: number }[] {
  return MUSCLES.flatMap((group) => {
    const covers = groupCovers(group);
    const sets = rows.filter((r) => covers.includes(r.muscle.toLowerCase())).reduce((sum, r) => sum + r.sets, 0);
    return sets ? [{ group, covers: covers.join(", "), sets }] : [];
  });
}

/** The starter lifts carry no muscles on the client (only the library rows do). Same names as the library. */
const STARTER_MUSCLES: Record<string, string[]> = {
  squat: ["quadriceps"],
  bench: ["chest"],
  deadlift: ["hamstrings"],
  ohp: ["shoulders"],
  row: ["lats"],
  pullup: ["lats"],
};

/** An exercise's primary muscles by their library names; empty when unknown. */
export function primaryMuscles(exerciseId: string, lookup: ExerciseLookup = exerciseById): readonly string[] {
  const raw = lookup(exerciseId)?.muscles;
  return raw?.length ? raw : (STARTER_MUSCLES[exerciseId] ?? []);
}

/** Muscle groups an exercise trains (its primary muscles), without repeats; empty when unknown. */
export function musclesOf(exerciseId: string, lookup?: ExerciseLookup): Muscle[] {
  const groups = primaryMuscles(exerciseId, lookup).map((m) => LIBRARY_GROUP[m.toLowerCase()]);
  return [...new Set(groups.filter((m): m is Muscle => !!m))];
}

export const MAX_TRAINED = 4;

/**
 * The muscle groups a workout hit, most work sets first (ties in MUSCLES order), at most four:
 * what the post-workout feedback asks about. Warm-ups, cool-downs and skipped sets don't count.
 */
export function musclesTrained(sets: readonly LoggedSet[]): Muscle[] {
  const counts = new Map<Muscle, number>();
  for (const s of sets) {
    if (!isWorkSet(s)) continue;
    for (const m of musclesOf(s.exerciseId)) counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || MUSCLES.indexOf(a[0]) - MUSCLES.indexOf(b[0]))
    .slice(0, MAX_TRAINED)
    .map(([m]) => m);
}
