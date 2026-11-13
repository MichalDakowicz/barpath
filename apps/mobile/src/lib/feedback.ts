import { FEEDBACK_COLUMNS, feedbackFromRow, feedbackToRow, type FeedbackMuscle, type FeedbackRow, type Level, type Muscle, type SessionFeedback } from "@barpath/core";
import { randomUUID } from "expo-crypto";
import { createDocStore } from "./docs";
import { flushWorkouts, workoutExists } from "./workouts";

// How a workout felt, per muscle group (pump, workload), overall (performance) and the next day (soreness).
// One row per (workout, muscle); saving again reuses the row's id, so the server's unique index holds.

const store = createDocStore<SessionFeedback, FeedbackRow>({
  table: "session_feedback",
  columns: FEEDBACK_COLUMNS,
  fromRow: feedbackFromRow,
  toRow: feedbackToRow,
  orphaned: (f) => !workoutExists(f.workoutId),
});

export const attachFeedback = store.attach;
export const detachFeedback = store.detach;
export const useFeedback = store.use;

export interface Answer {
  pump?: Level;
  workload?: Level;
  performance?: Level;
}

/** Send the rows once their workout is on the server (the foreign key rejects them before that). */
const send = () => void flushWorkouts().then(() => store.flush());

/** Save the post-workout answers; a muscle with no answer gets no row, and re-saving keeps what an earlier save or soreness answered. */
export function saveFeedback(workoutId: string, answers: Partial<Record<FeedbackMuscle, Answer>>) {
  const now = new Date().toISOString();
  const rows = (Object.entries(answers) as [FeedbackMuscle, Answer][]).flatMap(([muscle, a]) => {
    if (a.pump === undefined && a.workload === undefined && a.performance === undefined) return [];
    const old = store.get().find((f) => f.workoutId === workoutId && f.muscle === muscle);
    return [
      {
        ...old,
        id: old?.id ?? randomUUID(),
        workoutId,
        muscle,
        ...(a.pump !== undefined && { pump: a.pump }),
        ...(a.workload !== undefined && { workload: a.workload }),
        ...(a.performance !== undefined && { performance: a.performance }),
        createdAt: old?.createdAt ?? now,
        updatedAt: now,
      },
    ];
  });
  if (!rows.length) return;
  store.save(rows);
  send();
}

/** Save the next-day soreness answers onto the muscles' existing rows; null clears an answer. Rows that wouldn't change are left alone. */
export function saveSoreness(workoutId: string, answers: Partial<Record<Muscle, Level | null>>) {
  const now = new Date().toISOString();
  const rows = store
    .get()
    .filter((f) => {
      const answer = answers[f.muscle as Muscle];
      return f.workoutId === workoutId && f.muscle !== "overall" && answer !== undefined && (answer ?? undefined) !== f.soreness;
    })
    .map(({ soreness: _old, ...f }) => {
      const answer = answers[f.muscle as Muscle];
      return { ...f, ...(answer !== null && answer !== undefined && { soreness: answer }), updatedAt: now };
    });
  if (!rows.length) return;
  store.save(rows);
  send();
}
