import { adjustmentProposal, landmarkFromRow, LANDMARK_COLUMNS, weeklyAdjustment, type CoachChange, type LandmarkOverride, type LandmarkRow, type Plan, type Profile, type SessionFeedback, type Workout } from "@barpath/core";
import { coach } from "./coach";
import { supabase } from "./supabase";

// The weekly set adjustment as a change_log proposal, so it is accepted and undone like the coach's plan changes.
// One proposal per plan and week: the stored proposal (of any status) carries its week, and the rules read it back.

const APPLIED_VISIBLE_MS = 7 * 86_400_000;

async function loadLandmarks(): Promise<LandmarkOverride[]> {
  const { data, error } = await supabase.from("landmark").select(LANDMARK_COLUMNS);
  if (error) throw new Error("landmarks");
  return (data as LandmarkRow[]).flatMap((r) => landmarkFromRow(r) ?? []);
}

// Today re-runs this on every change of workouts or feedback; concurrent runs share one insert.
const storing = new Map<string, Promise<CoachChange | null>>();

interface Input {
  plan: Plan;
  workouts: readonly Workout[];
  feedback: readonly SessionFeedback[];
  profile: Pick<Profile, "experience">;
}

/**
 * The adjustment card's change: the open proposal, else a new one stored from last week's feedback,
 * else one accepted in the last week (so it can be undone). Throws when offline: nothing is stored
 * or shown, and the next call tries again.
 */
export async function currentAdjustment({ plan, workouts, feedback, profile }: Input): Promise<CoachChange | null> {
  const key = plan.id;
  const running = storing.get(key);
  if (running) return running;
  const run = (async () => {
    const log = await coach.adjustmentLog(plan.id);
    const open = log.find((c) => c.status === "proposed");
    if (open) return open;
    const result = weeklyAdjustment({ plan, workouts, feedback, landmarks: await loadLandmarks(), profile, changes: log });
    if (result) return coach.propose(adjustmentProposal(plan, result));
    return log.find((c) => c.status === "applied" && Date.now() - Date.parse(c.updatedAt) < APPLIED_VISIBLE_MS) ?? null;
  })().finally(() => storing.delete(key));
  storing.set(key, run);
  return run;
}
