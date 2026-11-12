import { useEffect, useState } from "react";
import { workoutFromRow, type Plan, type Workout } from "@barpath/core";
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
