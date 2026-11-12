import { useEffect, useState } from "react";
import { WORKOUT_COLUMNS, workoutFromRow, type Workout, type WorkoutRow } from "@barpath/core";
import { supabase } from "./supabase";

/** The signed-in user's workouts (logged on the phone), loaded once per screen; none in local mode. */
export function useWorkouts(): Workout[] {
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  useEffect(() => {
    let live = true;
    void supabase?.from("workout").select(WORKOUT_COLUMNS).then(({ data }) => {
      if (live && data) setWorkouts((data as WorkoutRow[]).map(workoutFromRow));
    });
    return () => {
      live = false;
    };
  }, []);
  return workouts;
}
