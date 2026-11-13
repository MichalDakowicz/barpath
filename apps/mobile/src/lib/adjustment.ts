import { adjustmentProposal, isAdjustmentSummary, landmarkFromRow, LANDMARK_COLUMNS, lastDeload, weeklyAdjustment, type CoachChange, type LandmarkOverride, type LandmarkRow, type Plan, type Profile, type SessionFeedback, type Workout } from "@barpath/core";
import { coach } from "./coach";
import { readPref, writePref } from "./db";
import { supabase } from "./supabase";

// The weekly set adjustment as a change_log proposal, so it is accepted and undone like the coach's plan changes.
// One proposal per plan and week: the week is remembered on this phone once its proposal is stored.

const APPLIED_VISIBLE_MS = 7 * 86_400_000;
const weekKey = (planId: string) => `adjust-week:${planId}`;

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
  profile: Pick<Profile, "goal" | "experience">;
}

/**
 * The adjustment card's change: the open proposal, else a new one stored from last week's feedback,
 * else one accepted in the last week (so it can be undone). Throws when offline: nothing is stored
 * or shown, and the next call tries again.
 */
export async function currentAdjustment({ plan, workouts, feedback, profile }: Input): Promise<CoachChange | null> {
  const rows = await coach.changes();
  const mine = rows.filter((c) => c.kind === "plan" && c.planId === plan.id && isAdjustmentSummary(c.summary));
  const open = mine.find((c) => c.status === "proposed");
  if (open) return open;

  const result = weeklyAdjustment({ plan, workouts, feedback, landmarks: await loadLandmarks(), profile, lastDeload: lastDeload(rows) });
  if (result && readPref(weekKey(plan.id)) !== result.week && !mine.some((c) => c.summary === result.summary)) {
    const key = `${plan.id}:${result.week}`;
    const made =
      storing.get(key) ??
      coach
        .propose(adjustmentProposal(plan, result))
        .then((c) => {
          writePref(weekKey(plan.id), result.week);
          return c;
        })
        .finally(() => storing.delete(key));
    storing.set(key, made);
    const stored = await made;
    if (stored) return stored;
  }
  return mine.find((c) => c.status === "applied" && Date.now() - Date.parse(c.at) < APPLIED_VISIBLE_MS) ?? null;
}
