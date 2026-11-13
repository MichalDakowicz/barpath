import { FEEDBACK_COLUMNS, feedbackFromRow, feedbackToRow, type FeedbackMuscle, type FeedbackRow, type Level, type Muscle, type SessionFeedback } from "@barpath/core";
import { randomUUID } from "expo-crypto";
import { readPref, writePref } from "./db";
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

/** Save the next-day soreness answers onto the muscles' existing rows. */
export function saveSoreness(workoutId: string, answers: Partial<Record<Muscle, Level>>) {
  const now = new Date().toISOString();
  const rows = store
    .get()
    .filter((f) => f.workoutId === workoutId && f.muscle !== "overall" && answers[f.muscle as Muscle] !== undefined)
    .map((f) => ({ ...f, soreness: answers[f.muscle as Muscle]!, updatedAt: now }));
  if (!rows.length) return;
  store.save(rows);
  send();
}

const dismissKey = (workoutId: string) => `soreness-dismissed:${workoutId}`;

export const sorenessDismissed = (workoutId: string) => readPref(dismissKey(workoutId)) === "1";

/** Hide the soreness card for a workout, on this phone only. */
export const dismissSoreness = (workoutId: string) => writePref(dismissKey(workoutId), "1");
