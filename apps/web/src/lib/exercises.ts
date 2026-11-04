export type Accent = "red" | "blue" | "yellow" | "green" | "orange" | "pink";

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
