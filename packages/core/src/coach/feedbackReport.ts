import type { ExerciseLookup } from "../exercises";
import { PERFORMANCE_OPTIONS, PUMP_OPTIONS, SORENESS_OPTIONS, WORKLOAD_OPTIONS, type LevelOption, type SessionFeedback } from "../feedback";
import { landmarksFor, type LandmarkOverride } from "../landmarks";
import { MUSCLES } from "../muscles";
import type { LoggedSet } from "../pr";
import type { Experience } from "../profile";
import { loggedVolume } from "../volume";

const label = (options: readonly LevelOption[], v: number | undefined) => (v === undefined ? undefined : options.find((o) => o.value === v)?.label.toLowerCase());

export interface FeedbackReportInput {
  /** Newest first. */
  feedback: readonly SessionFeedback[];
  /** Logged sets of the last week or more; the last seven days count toward the volume. */
  sets: readonly LoggedSet[];
  landmarks: readonly LandmarkOverride[];
  experience: Experience | null;
  now: Date;
  /** The lifter's own exercises. */
  lookup: ExerciseLookup;
}

/** What the coach's get_feedback tool returns: the feedback in words, and this week's hard sets against MEV and MRV. */
export function feedbackReport(i: FeedbackReportInput) {
  const done = loggedVolume(i.sets, new Date(i.now.getTime() - 7 * 86_400_000).toISOString(), i.now.toISOString(), i.lookup);
  const marks = landmarksFor(i.experience, i.landmarks);
  return {
    feedback: i.feedback.map((f) => ({
      date: f.createdAt.slice(0, 10),
      muscle: f.muscle,
      pump: label(PUMP_OPTIONS, f.pump),
      workload: label(WORKLOAD_OPTIONS, f.workload),
      performance: label(PERFORMANCE_OPTIONS, f.performance),
      soreness: label(SORENESS_OPTIONS, f.soreness),
    })),
    weekly_sets: MUSCLES.map((m) => ({ muscle: m, sets_last_7_days: done[m] ?? 0, mev: marks[m].mev, mrv: marks[m].mrv })),
  };
}
