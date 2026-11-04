import { STANDARD_PLATES, type PlateStock } from "./plates";

export type Goal = "strength" | "hypertrophy" | "hybrid";
export type Tone = "buddy" | "professional";
export type EffortScale = "rpe" | "rir";

/** The `profile` row fields the apps read and edit. */
export interface Profile {
  display_name: string | null;
  goal: Goal;
  tone: Tone;
  bar_kg: number;
  effort_scale: EffortScale;
  /** Plates the user owns or their gym has; plate math and warm-ups round to these. */
  plates: PlateStock[];
}

export const PROFILE_DEFAULTS: Profile = { display_name: null, goal: "hybrid", tone: "buddy", bar_kg: 20, effort_scale: "rpe", plates: STANDARD_PLATES };
export const PROFILE_COLUMNS = "display_name, goal, tone, bar_kg, effort_scale, plates";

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

export const EFFORT_OPTIONS: Option<EffortScale>[] = [
  { value: "rpe", label: "RPE", hint: "Effort out of 10" },
  { value: "rir", label: "RIR", hint: "Reps left in the tank" },
];

/** Set how many of one plate size there are (0 removes it); heaviest first. */
export function setPlateCount(stock: readonly PlateStock[], kg: number, count: number): PlateStock[] {
  const rest = stock.filter((p) => p.kg !== kg);
  return (count > 0 ? [...rest, { kg, count }] : rest).sort((a, b) => b.kg - a.kg);
}
