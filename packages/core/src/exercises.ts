import type { LoggedSet } from "./pr";
import type { Accent } from "./theme";

export interface Exercise {
  id: string;
  name: string;
  /** Word that goes on the sticker in "Time to squat." */
  short: string;
  accent: Accent;
}

/** Starter list until free-exercise-db is seeded into Postgres. */
export const EXERCISES: Exercise[] = [
  { id: "squat", name: "Back squat", short: "squat", accent: "red" },
  { id: "bench", name: "Bench press", short: "bench", accent: "blue" },
  { id: "deadlift", name: "Deadlift", short: "deadlift", accent: "yellow" },
  { id: "ohp", name: "Overhead press", short: "press", accent: "green" },
  { id: "row", name: "Barbell row", short: "row", accent: "orange" },
  { id: "pullup", name: "Weighted pull-up", short: "pull-ups", accent: "pink" },
];

export const exerciseById = (id: string) => EXERCISES.find((e) => e.id === id);

const MAIN_LIFTS = ["squat", "bench", "deadlift", "ohp"];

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
