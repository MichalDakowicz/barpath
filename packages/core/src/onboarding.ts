import type { PlanSession } from "./plan";
import type { Gym } from "./gym";
import type { GenerateInput } from "./coach/generate";
import { isLoadedMainLift } from "./coach/generate";
import { e1rm } from "./e1rm";
import type { PrEntryInput } from "./prEntry";
import { localDay } from "./prEntry";
import type { PrefKind } from "./prefs";
import { canBeUnder18, type EffortScale, type Experience, type Goal, type Profile, type SessionMinutes, type Sex } from "./profile";

// The phone's first-run flow: a scripted chat, no LLM. These are its steps, answers and the
// pure mapping from answers to profile fields, PR entries and a first plan.

export const ONBOARDING_STEPS = ["goal", "about", "time", "gym", "maxes", "prefs", "watch", "key", "plan"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** 1-based position of a step, for a "3 of 8" indicator. */
export const stepProgress = (step: OnboardingStep) => ({ index: ONBOARDING_STEPS.indexOf(step) + 1, total: ONBOARDING_STEPS.length });

/** The main lifts asked in the maxes step; also the strength priority-lift options. */
export const MAX_LIFTS = [
  { id: "squat", label: "Squat" },
  { id: "bench", label: "Bench press" },
  { id: "deadlift", label: "Deadlift" },
  { id: "ohp", label: "Overhead press" },
] as const;

/** Exercises offered as like / dislike / avoid chips. */
export const POPULAR_EXERCISES = [
  { id: "squat", label: "Back squat" },
  { id: "bench", label: "Bench press" },
  { id: "deadlift", label: "Deadlift" },
  { id: "ohp", label: "Overhead press" },
  { id: "row", label: "Barbell row" },
  { id: "pullup", label: "Pull-ups" },
  { id: "romanian_deadlift", label: "Romanian deadlift" },
  { id: "dumbbell_lunges", label: "Lunges" },
  { id: "leg_press", label: "Leg press" },
  { id: "dips_-_triceps_version", label: "Dips" },
  { id: "barbell_curl", label: "Barbell curl" },
  { id: "face_pull", label: "Face pulls" },
] as const;

/** How the lifter knows a max. `rpe` is RPE (5-10), already converted from RIR. */
export type MaxAnswer =
  | { kind: "1rm"; weight: number }
  | { kind: "reps"; weight: number; reps: number; rpe?: number }
  | { kind: "unknown" };

const validWeight = (w: number) => Number.isFinite(w) && w > 0 && w <= 1000;
const validRpe = (r: number | undefined) => r === undefined || (r >= 5 && r <= 10 && (r * 2) % 1 === 0);

/** Live e1RM readout; undefined for "I don't know" or an answer outside sane bounds. */
export function maxE1rm(a: MaxAnswer): number | undefined {
  if (a.kind === "unknown" || !validWeight(a.weight)) return undefined;
  if (a.kind === "1rm") return a.weight;
  if (!Number.isInteger(a.reps) || a.reps < 1 || a.reps > 12 || !validRpe(a.rpe)) return undefined;
  return e1rm(a.weight, a.reps, a.rpe);
}

/** A known max as the input for `prEntry`, dated today; null when unknown or invalid. */
export function maxPrEntry(lift: string, a: MaxAnswer, scale: EffortScale, bodyweight?: number, now = new Date()): PrEntryInput | null {
  if (maxE1rm(a) === undefined || a.kind === "unknown") return null;
  const reps = a.kind === "1rm" ? 1 : a.reps;
  const rpe = a.kind === "reps" ? a.rpe : undefined;
  return {
    exerciseId: lift,
    weight: a.weight,
    reps,
    scale,
    day: localDay(now),
    ...(rpe === undefined ? {} : { effort: scale === "rir" ? 10 - rpe : rpe }),
    ...(bodyweight === undefined ? {} : { bodyweight }),
  };
}

export const MIN_AGE = 13;
export const MAX_AGE = 100;

export function ageToBirthYear(age: number, now = new Date()): number | null {
  return Number.isInteger(age) && age >= MIN_AGE && age <= MAX_AGE ? now.getFullYear() - age : null;
}

export function birthYearToAge(year: number, now = new Date()): number | null {
  const age = now.getFullYear() - year;
  return age >= MIN_AGE && age <= MAX_AGE ? age : null;
}

/** Everything the flow collected; a skipped step leaves its fields undefined. */
export interface OnboardingAnswers {
  goal?: Goal;
  /** Strength only: exercise ids from MAX_LIFTS. */
  priority?: string[];
  experience?: Experience;
  bodyweight?: number;
  height?: number;
  sex?: Sex;
  age?: number;
  days?: number;
  minutes?: SessionMinutes;
  maxes?: Record<string, MaxAnswer>;
  prefs?: Record<string, PrefKind>;
}

/** Profile fields to save: only what was answered. */
export function onboardingProfilePatch(a: OnboardingAnswers, now = new Date()): Partial<Profile> {
  const birth = a.age === undefined ? null : ageToBirthYear(a.age, now);
  const patch: Partial<Profile> = {
    goal: a.goal,
    experience: a.experience,
    bodyweight_kg: a.bodyweight,
    height_cm: a.height,
    sex: a.sex,
    birth_year: birth ?? undefined,
    days_per_week: a.days,
    session_minutes: a.minutes,
    priority_lifts: a.goal === "strength" ? a.priority : undefined,
  };
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
}

export interface OnboardingLookups {
  /** Goal from the profile, used when the goal step was skipped. */
  goal: Goal;
  /** From the profile, used when the age was not answered. */
  birthYear: number | null;
  gym: Gym | null;
  bar?: number;
  /** Best e1RM per exercise id from sets already logged. */
  bestE1rms: Readonly<Record<string, number>>;
  newId: () => string;
}

/** The first plan's input: skipped steps fall back to the profile goal and 3 days. */
export function onboardingGenerateInput(a: OnboardingAnswers, l: OnboardingLookups, now = new Date()): GenerateInput {
  const e1rms: Record<string, number> = { ...l.bestE1rms };
  for (const [id, m] of Object.entries(a.maxes ?? {})) {
    const v = maxE1rm(m);
    if (v !== undefined && v > (e1rms[id] ?? 0)) e1rms[id] = v;
  }
  const prefs = Object.entries(a.prefs ?? {});
  const ids = (kind: PrefKind) => new Set(prefs.filter(([, p]) => p === kind).map(([id]) => id));
  const goal = a.goal ?? l.goal;
  const birthYear = (a.age === undefined ? null : ageToBirthYear(a.age, now)) ?? l.birthYear;
  return {
    goal,
    under18: canBeUnder18(birthYear, now),
    daysPerWeek: a.days ?? 3,
    gym: l.gym,
    ...(l.bar === undefined ? {} : { bar: l.bar }),
    e1rms,
    avoid: ids("avoid"),
    liked: ids("like"),
    ...(a.minutes === undefined ? {} : { sessionMinutes: a.minutes }),
    ...(goal === "strength" && a.priority?.length ? { priority: a.priority } : {}),
    newId: l.newId,
  };
}

/**
 * Loaded main lifts in a session that have no e1RM and no planned weight: Today shows a calibration
 * hint. `e1rms` should hold the best e1RM from all logged sets, not just recent ones.
 */
export function calibrationLifts(session: PlanSession, e1rms: Readonly<Record<string, number>>): string[] {
  return session.exercises
    .filter((e) => isLoadedMainLift(e.exerciseId) && !e1rms[e.exerciseId] && e.sets.every((s) => s.weight === undefined))
    .map((e) => e.exerciseId);
}

/** The answers a re-run starts from: what the profile already holds. */
export function profileAnswers(p: Profile, now = new Date()): OnboardingAnswers {
  const age = p.birth_year === null ? null : birthYearToAge(p.birth_year, now);
  const a: OnboardingAnswers = {
    goal: p.goal,
    priority: p.goal === "strength" && p.priority_lifts.length ? p.priority_lifts : undefined,
    experience: p.experience ?? undefined,
    bodyweight: p.bodyweight_kg ?? undefined,
    height: p.height_cm ?? undefined,
    sex: p.sex ?? undefined,
    age: age ?? undefined,
    days: p.days_per_week ?? undefined,
    minutes: p.session_minutes ?? undefined,
  };
  return Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined));
}
