import { useEffect, useState } from "react";
import { workoutFromRow, type Plan, type StoredSet, type Workout } from "@barpath/core";
import { supabase } from "./supabase";

export interface CycleWorkouts {
  /** The plan's finished workouts since its cycle began; null until loaded or when loading failed. */
  workouts: Workout[] | null;
  error: string | null;
}

/** What the cycle position needs, loaded once per screen: the workouts are logged on the phone. None in local mode. */
export function useCycleWorkouts(plan: Plan): CycleWorkouts {
  const [state, setState] = useState<CycleWorkouts>({ workouts: null, error: null });
  const active = !!plan.blocks?.length;
  useEffect(() => {
    if (!active) return;
    if (!supabase) {
      setState({ workouts: [], error: null });
      return;
    }
    let live = true;
    let q = supabase.from("workout").select("id, plan_id, session_id, name, started_at, ended_at").eq("plan_id", plan.id).not("ended_at", "is", null);
    if (plan.cycleStart) q = q.gte("started_at", plan.cycleStart);
    void q.then(({ data, error }) => {
      if (!live) return;
      if (error || !data) setState({ workouts: null, error: "Couldn't load your workouts, so the cycle position isn't shown." });
      else setState({ workouts: data.map((r) => workoutFromRow({ ...r, exercises: [] })), error: null });
    });
    return () => {
      live = false;
    };
  }, [active, plan.id, plan.cycleStart]);
  return state;
}

/** The workouts behind the sets in History; reloaded when sets from a workout not loaded yet show up. Empty in local mode. */
export function useHistoryWorkouts(sets: readonly StoredSet[]): Workout[] {
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const wanted = new Set(sets.flatMap((s) => (s.workoutId ? [s.workoutId] : [])));
  const missing = [...wanted].filter((id) => !workouts.some((w) => w.id === id)).length;
  useEffect(() => {
    if (!supabase || missing === 0) return;
    let live = true;
    void supabase
      .from("workout")
      .select("id, plan_id, session_id, name, started_at, ended_at")
      .then(({ data }) => {
        if (live && data) setWorkouts(data.map((r) => workoutFromRow({ ...r, exercises: [] })));
      });
    return () => {
      live = false;
    };
  }, [missing]);
  return workouts;
}
