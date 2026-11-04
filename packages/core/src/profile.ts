export type Goal = "strength" | "hypertrophy" | "hybrid";
export type Tone = "buddy" | "professional";

/** The `profile` row fields the apps read and edit. */
export interface Profile {
  display_name: string | null;
  goal: Goal;
  tone: Tone;
  bar_kg: number;
}

export const PROFILE_DEFAULTS: Profile = { display_name: null, goal: "hybrid", tone: "buddy", bar_kg: 20 };
export const PROFILE_COLUMNS = "display_name, goal, tone, bar_kg";

export interface Option<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

export const GOAL_OPTIONS: Option<Goal>[] = [
  { value: "strength", label: "Strength", hint: "1–5 reps, max tests" },
  { value: "hypertrophy", label: "Size", hint: "6–15 reps, volume" },
  { value: "hybrid", label: "Hybrid", hint: "Heavy main lift + volume" },
];

export const TONE_OPTIONS: Option<Tone>[] = [
  { value: "buddy", label: "Training buddy", hint: "Casual, a bit of hype" },
  { value: "professional", label: "Professional", hint: "Calm and factual" },
];

export const BAR_WEIGHTS = [20, 15, 10, 7.5];
