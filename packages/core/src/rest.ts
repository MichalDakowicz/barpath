import { exerciseById } from "./exercises";
import type { PlanExercise } from "./plan";

// Rest between sets: the default per exercise and the countdown's arithmetic. The timer is
// an end time, not a ticking counter, so it keeps going while the app is in the background.

export const REST_STEP = 15;
export const REST_MIN = 15;
export const REST_MAX = 600;
const FALLBACK_REST = 120;

/** Seconds to rest after a set: the plan's choice, else the exercise's default. */
export const restFor = (e: Pick<PlanExercise, "exerciseId" | "rest">) => e.rest ?? exerciseById(e.exerciseId)?.rest ?? FALLBACK_REST;

/** One rest step up or down, kept within 0:15–10:00. */
export const stepRest = (seconds: number, dir: -1 | 1) => Math.min(REST_MAX, Math.max(REST_MIN, seconds + dir * REST_STEP));

export interface RestTimer {
  /** Epoch ms. */
  endsAt: number;
  /** Seconds the bar counts down from; ± changes it with the end time. */
  total: number;
  /** Exercise the rest is for. */
  exerciseId: string;
}

export const startRest = (exerciseId: string, seconds: number, now: number): RestTimer => ({ endsAt: now + seconds * 1000, total: seconds, exerciseId });

/** Whole seconds left, rounded up so the clock shows 0:00 only once time is up. */
export const restLeft = (t: RestTimer, now: number) => Math.max(0, Math.ceil((t.endsAt - now) / 1000));

/** Add or take off time; taking off more than is left ends the rest. */
export function adjustRest(t: RestTimer, seconds: number, now: number): RestTimer {
  const left = Math.max(0, t.endsAt - now) + seconds * 1000;
  return { ...t, endsAt: now + Math.max(0, left), total: Math.max(1, t.total + seconds) };
}

/** "1:05". */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
