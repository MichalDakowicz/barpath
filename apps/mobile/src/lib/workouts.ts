import { startWorkout, withoutLostPlan, WORKOUT_COLUMNS, workoutFromRow, workoutToRow, type Plan, type PlanSession, type Workout, type WorkoutRow } from "@barpath/core";
import { randomUUID } from "expo-crypto";
import { createDocStore } from "./docs";
import { planExists, refreshPlans } from "./plans";

// The signed-in user's workouts. At most one is in progress (no end time) at a time.

const store = createDocStore<Workout, WorkoutRow>({
  table: "workout",
  columns: WORKOUT_COLUMNS,
  fromRow: workoutFromRow,
  toRow: workoutToRow,
  repair: (w, error) => {
    const known = !!w.planId && planExists(w.planId);
    // Still here but refused: not sent yet, or deleted on another device. Sync the plans before the next try.
    if (known && error.code === "23503") refreshPlans();
    return withoutLostPlan(w, error, known);
  },
});

export const attachWorkouts = store.attach;
export const detachWorkouts = store.detach;
export const useWorkouts = store.use;
/** Sets reference their workout, so the set sync sends workouts first. */
export const flushWorkouts = store.flush;
/** The server drops a finished workout once its last set is deleted, so deletes call this. */
export const refreshWorkouts = store.refresh;

/** Whether a workout is still on the device (not deleted), whether or not the server has it yet. */
export const workoutExists = (id: string) => store.get().some((w) => w.id === id);

export const activeWorkout = (workouts: readonly Workout[]) => workouts.find((w) => !w.endedAt);

/** Start a workout, or return the one already in progress. */
export function beginWorkout(plan?: Plan, session?: PlanSession): Workout {
  const open = activeWorkout(store.get());
  if (open) return open;
  const w = startWorkout(randomUUID(), new Date().toISOString(), plan, session);
  store.save([w]);
  return w;
}

export function saveWorkout(w: Workout) {
  store.save([w]);
}

/** End the workout; one with no sets logged is dropped instead of kept empty. */
export function finishWorkout(w: Workout, setCount: number) {
  if (setCount === 0) store.remove(w.id);
  else store.save([{ ...w, endedAt: new Date().toISOString() }]);
}
