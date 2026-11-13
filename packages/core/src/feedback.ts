import type { Workout } from "./plan";
import type { FeedbackMuscle, Muscle } from "./muscles";

// Post-workout feedback: per muscle group trained (pump, workload), one overall row (performance),
// and soreness asked the next day on the same rows. Answers are 0 to 2, low to high.

export type Level = 0 | 1 | 2;

export interface SessionFeedback {
  id: string;
  workoutId: string;
  muscle: FeedbackMuscle;
  pump?: Level;
  workload?: Level;
  /** Only on the "overall" row. */
  performance?: Level;
  /** Asked the day after; absent until answered. */
  soreness?: Level;
  createdAt: string;
  updatedAt: string;
}

/** `session_feedback` as Supabase returns it. */
export interface FeedbackRow {
  id: string;
  workout_id: string;
  muscle: string;
  pump: number | null;
  workload: number | null;
  performance: number | null;
  soreness: number | null;
  created_at: string;
  updated_at: string;
}

export const FEEDBACK_COLUMNS = "id, workout_id, muscle, pump, workload, performance, soreness, created_at, updated_at";

const opt = <K extends string>(key: K, v: number | null) => (v === 0 || v === 1 || v === 2 ? { [key]: v } : {}) as { [P in K]?: Level };

export const feedbackFromRow = (r: FeedbackRow): SessionFeedback => ({
  id: r.id,
  workoutId: r.workout_id,
  muscle: r.muscle as FeedbackMuscle,
  ...opt("pump", r.pump),
  ...opt("workload", r.workload),
  ...opt("performance", r.performance),
  ...opt("soreness", r.soreness),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** The editable columns; a missing answer is sent as null, so saving a row replaces it whole. */
export const feedbackToRow = (f: SessionFeedback) => ({
  id: f.id,
  workout_id: f.workoutId,
  muscle: f.muscle,
  pump: f.pump ?? null,
  workload: f.workload ?? null,
  performance: f.performance ?? null,
  soreness: f.soreness ?? null,
});

export interface LevelOption {
  value: Level;
  label: string;
}

export const PUMP_OPTIONS: LevelOption[] = [
  { value: 0, label: "Low" },
  { value: 1, label: "OK" },
  { value: 2, label: "Great" },
];

export const WORKLOAD_OPTIONS: LevelOption[] = [
  { value: 0, label: "Easy" },
  { value: 1, label: "About right" },
  { value: 2, label: "Too much" },
];

export const PERFORMANCE_OPTIONS: LevelOption[] = [
  { value: 0, label: "Worse than expected" },
  { value: 1, label: "As expected" },
  { value: 2, label: "Better than expected" },
];

export const SORENESS_OPTIONS: LevelOption[] = [
  { value: 0, label: "Not sore" },
  { value: 1, label: "A bit" },
  { value: 2, label: "Still sore" },
];

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export interface SorenessDue {
  workout: Workout;
  /** The muscles whose soreness is still unanswered, in the order they were asked. */
  muscles: Muscle[];
}

/**
 * The workout whose soreness card belongs on Today: it finished yesterday (local time), has
 * feedback, and some muscle there has no soreness answer yet. Null when nothing is due. With `answered`
 * the muscles already answered count too, for editing the answers.
 */
export function sorenessDue(workouts: readonly Workout[], feedback: readonly SessionFeedback[], now = new Date(), answered = false): SorenessDue | null {
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const due = workouts
    .filter((w) => w.endedAt && dayKey(new Date(w.endedAt)) === yesterday)
    .sort((a, b) => (b.endedAt ?? "").localeCompare(a.endedAt ?? ""));
  for (const workout of due) {
    const muscles = feedback
      .filter((f) => f.workoutId === workout.id && f.muscle !== "overall" && (answered || f.soreness === undefined))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((f) => f.muscle as Muscle);
    if (muscles.length) return { workout, muscles };
  }
  return null;
}
