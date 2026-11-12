import type { PlanBlock } from "./blocks";
import type { SetKind } from "./setKind";

// Hand-built plans: sessions of exercises with per-set targets, and which session is up next.

export interface PlanSet {
  reps: number;
  /** Blank: prefilled from the last time this exercise was done. */
  weight?: number;
  rir?: number;
  /** Omitted for normal sets. */
  kind?: SetKind;
}

export interface PlanExercise {
  exerciseId: string;
  sets: PlanSet[];
  /** Rest after each set, in seconds; omitted: the exercise's default. */
  rest?: number;
}

export interface PlanSession {
  id: string;
  name: string;
  exercises: PlanExercise[];
}

export interface Plan {
  id: string;
  name: string;
  /** ISO weekdays, 1 = Monday. Empty: no fixed days, the sessions just loop. */
  trainingDays: number[];
  active: boolean;
  sessions: PlanSession[];
  /** A strength cycle over the sessions; empty or missing: the plan just loops its sessions. */
  blocks?: PlanBlock[];
  /** When the current cycle began; earlier workouts don't count toward its position. */
  cycleStart?: string;
  updatedAt: string;
}

export interface Workout {
  id: string;
  planId?: string;
  sessionId?: string;
  name: string;
  startedAt: string;
  endedAt?: string;
  /** Copied from the plan session when the workout starts, then edited (extra sets, exercises). */
  exercises: PlanExercise[];
}

/** `plan` as Supabase returns it. */
export interface PlanRow {
  id: string;
  name: string;
  training_days: number[];
  active: boolean;
  sessions: PlanSession[];
  blocks: PlanBlock[] | null;
  cycle_start: string | null;
  updated_at: string;
}

export const PLAN_COLUMNS = "id, name, training_days, active, sessions, blocks, cycle_start, updated_at";

export const planFromRow = (r: PlanRow): Plan => ({
  id: r.id,
  name: r.name,
  trainingDays: r.training_days,
  active: r.active,
  sessions: r.sessions,
  updatedAt: r.updated_at,
  ...(r.blocks?.length ? { blocks: r.blocks } : {}),
  ...(r.cycle_start ? { cycleStart: r.cycle_start } : {}),
});

export const planToRow = (p: Plan) => ({
  id: p.id,
  name: p.name,
  training_days: p.trainingDays,
  active: p.active,
  sessions: p.sessions,
  // Only sent when the plan carries them, so a copy that never saw the cycle can't wipe it.
  ...("blocks" in p && { blocks: p.blocks ?? [] }),
  ...("cycleStart" in p && { cycle_start: p.cycleStart ?? null }),
});

export const isoWeekday = (d: Date) => ((d.getDay() + 6) % 7) + 1;

/**
 * The session after the last finished workout of this plan, looping. A missed day doesn't
 * skip a session: it waits for the next training day.
 */
export function nextSession(plan: Plan, workouts: readonly Workout[]): PlanSession | null {
  if (!plan.sessions.length) return null;
  let last: Workout | undefined;
  for (const w of workouts) {
    if (w.planId === plan.id && w.endedAt && (!last || w.startedAt > last.startedAt)) last = w;
  }
  const i = last ? plan.sessions.findIndex((s) => s.id === last.sessionId) : -1;
  return plan.sessions[(i + 1) % plan.sessions.length]!;
}

export interface PlanDay {
  session: PlanSession;
  /** False on a rest day; the session is still shown so you can train anyway. */
  training: boolean;
  /** Days until the next training day; 0 when today is one. */
  daysUntil: number;
}

export function planDay(plan: Plan, workouts: readonly Workout[], now = new Date()): PlanDay | null {
  const session = nextSession(plan, workouts);
  if (!session) return null;
  if (!plan.trainingDays.length) return { session, training: true, daysUntil: 0 };
  const today = isoWeekday(now);
  let daysUntil = 0;
  while (daysUntil < 7 && !plan.trainingDays.includes(((today - 1 + daysUntil) % 7) + 1)) daysUntil++;
  return { session, training: daysUntil === 0, daysUntil };
}

/** `workout` as Supabase returns it. */
export interface WorkoutRow {
  id: string;
  plan_id: string | null;
  session_id: string | null;
  name: string;
  started_at: string;
  ended_at: string | null;
  exercises: PlanExercise[];
}

export const WORKOUT_COLUMNS = "id, plan_id, session_id, name, started_at, ended_at, exercises";

export const workoutFromRow = (r: WorkoutRow): Workout => ({
  id: r.id,
  name: r.name,
  startedAt: r.started_at,
  exercises: r.exercises,
  ...(r.plan_id ? { planId: r.plan_id } : {}),
  ...(r.session_id ? { sessionId: r.session_id } : {}),
  ...(r.ended_at ? { endedAt: r.ended_at } : {}),
});

export const workoutToRow = (w: Workout) => ({
  id: w.id,
  plan_id: w.planId ?? null,
  session_id: w.sessionId ?? null,
  name: w.name,
  started_at: w.startedAt,
  ended_at: w.endedAt ?? null,
  exercises: w.exercises,
});
