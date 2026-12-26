import { STANDARD_PLATES, type PlateStock } from "./plates";

export type Goal = "strength" | "hypertrophy" | "hybrid";
export type Tone = "buddy" | "professional";
export type EffortScale = "rpe" | "rir";
export type Experience = "lt1" | "1to3" | "3to5" | "5plus";
export type Sex = "male" | "female";
export type SessionMinutes = 45 | 60 | 90 | 120;

/** The `profile` row fields the apps read and edit. */
export interface Profile {
  display_name: string | null;
  goal: Goal;
  tone: Tone;
  bar_kg: number;
  effort_scale: EffortScale;
  /** Plates the user owns or their gym has; plate math and warm-ups round to these. */
  plates: PlateStock[];
  /** Onboarding answers; null until asked (or skipped). */
  experience: Experience | null;
  bodyweight_kg: number | null;
  height_cm: number | null;
  sex: Sex | null;
  birth_year: number | null;
  days_per_week: number | null;
  session_minutes: SessionMinutes | null;
  /** Exercise ids a strength lifter wants prioritised. */
  priority_lifts: string[];
  /** Null: onboarding not done yet. */
  onboarded_at: string | null;
}

export const PROFILE_DEFAULTS: Profile = {
  display_name: null,
  goal: "hybrid",
  tone: "buddy",
  bar_kg: 20,
  effort_scale: "rpe",
  plates: STANDARD_PLATES,
  experience: null,
  bodyweight_kg: null,
  height_cm: null,
  sex: null,
  birth_year: null,
  days_per_week: null,
  session_minutes: null,
  priority_lifts: [],
  onboarded_at: null,
};
export const PROFILE_COLUMNS =
  "display_name, goal, tone, bar_kg, effort_scale, plates, experience, bodyweight_kg, height_cm, sex, birth_year, days_per_week, session_minutes, priority_lifts, onboarded_at";

type Numeric = "bar_kg" | "bodyweight_kg" | "height_cm";

/** A `profile` row as PostgREST returns it: numeric columns can arrive as strings. */
export type ProfileRow = Omit<Profile, Numeric> & { bar_kg: number | string; bodyweight_kg: number | string | null; height_cm: number | string | null };

const num = (v: number | string | null) => (v === null ? null : Number(v));

export const profileFromRow = (row: ProfileRow): Profile => ({
  ...row,
  bar_kg: Number(row.bar_kg),
  bodyweight_kg: num(row.bodyweight_kg),
  height_cm: num(row.height_cm),
});

/** Whether someone may still be under 18: turning 18 this year can still mean 17 today. False when the year is unknown. */
export const canBeUnder18 = (birthYear: number | null | undefined, now = new Date()): boolean => birthYear != null && now.getFullYear() - birthYear <= 18;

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

export const EXPERIENCE_OPTIONS: Option<Experience>[] = [
  { value: "lt1", label: "< 1 year" },
  { value: "1to3", label: "1–3 years" },
  { value: "3to5", label: "3–5 years" },
  { value: "5plus", label: "5+ years" },
];

export const SEX_OPTIONS: Option<Sex>[] = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
];

export const SESSION_MINUTES: SessionMinutes[] = [45, 60, 90, 120];
