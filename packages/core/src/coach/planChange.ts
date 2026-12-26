import { PLAN_COLUMNS, planFromRow, planToRow, type Plan, type PlanRow } from "../plan";
import { newPlanOf, previousActiveOf, sessionsOf } from "./change";
import type { CoachBackend, CoachChange } from "./client";
import { sameJson } from "./diff";
import { toPlan } from "./generate";

// Accepting and undoing coach changes to plans. The plan may have been edited since, on this device,
// on another one or by an outside agent, and such an edit is never overwritten: a change is written
// only over the content it was made for, checked on the server's copy.

type Db = Pick<CoachBackend, "from">;

/** A change that adds a whole plan. A change to a plan since deleted also has no `planId`; its `after` is a list of sessions. */
export const isNewPlan = (change: CoachChange) => change.kind === "plan" && change.planId === null && !Array.isArray(change.after);

/** Whether the plan is still what accepting the new-plan change made of it. */
function untouched(plan: Plan, change: CoachChange): boolean {
  const draft = newPlanOf(change.after);
  return (
    !!draft &&
    plan.active &&
    sameJson([plan.name, plan.trainingDays, plan.sessions, plan.blocks ?? []], [draft.name, draft.trainingDays, draft.sessions, draft.blocks]) &&
    // The cycle starts just before the change is marked applied; a later start is a restarted cycle.
    !(plan.cycleStart && Date.parse(plan.cycleStart) > Date.parse(change.updatedAt))
  );
}

/** Why a proposed plan change can't be accepted, or an applied one undone, on these plans, as a line for its card; null when it can. */
export function changeRefusal(change: CoachChange, plans: readonly Plan[]): string | null {
  if (change.kind !== "plan") return null;
  const proposed = change.status === "proposed";
  const edited = "Your plan changed after this, so it can't be undone.";
  if (isNewPlan(change)) {
    if (proposed) return null;
    const made = plans.find((p) => p.id === change.id);
    if (made && !untouched(made, change)) return edited;
    const back = previousActiveOf(change.before);
    return back && !plans.some((p) => p.id === back) ? "The plan you had before this no longer exists, so it can't be undone." : null;
  }
  const plan = plans.find((p) => p.id === change.planId);
  if (!plan) return "The plan this was for no longer exists.";
  // Either side is fine: a plan that already holds the result only misses its status (an earlier try was cut off).
  if (sameJson(plan.sessions, change.before) || sameJson(plan.sessions, change.after)) return null;
  return proposed ? "You edited this plan after the coach proposed this, so it can't be applied. Ask for a new version." : edited;
}

function ok<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw new Error("plan change");
  return data;
}

/** Unique violation: the row is already there. */
const taken = (error: { code?: string } | null) => error?.code === "23505";

/** Swaps the plan's sessions. False when the row was written since it was read. */
async function swapSessions(db: Db, change: CoachChange, plan: Plan): Promise<boolean> {
  const sessions = sessionsOf(change.status === "proposed" ? change.after : change.before);
  if (sameJson(plan.sessions, sessions)) return true;
  return ok<unknown[]>(await db.from("plan").update({ sessions }).eq("id", plan.id).eq("updated_at", plan.updatedAt).select("id")).length > 0;
}

/** Adds the new plan under the change's id, so undo can find it, and makes it the active one. False when another plan was made active since the plans were read. */
async function addPlan(db: Db, change: CoachChange, plans: readonly Plan[]): Promise<boolean> {
  const draft = newPlanOf(change.after);
  if (!draft) throw new Error("draft");
  const current = plans.find((p) => p.active && p.id !== change.id);
  const added = plans.some((p) => p.id === change.id);
  // Undo brings back the plan switched off here, not the one that was active when this was proposed. With the
  // new plan there and no other one active, an earlier try was cut off after the switch: what it stored stays.
  if (current || !added) {
    const before = { activePlanId: current?.id ?? null };
    if (!ok<unknown[]>(await db.from("change_log").update({ before }).eq("id", change.id).select("id")).length) throw new Error("plan change");
  }
  if (!added) {
    const { error } = await db.from("plan").insert(planToRow(toPlan({ ...draft, notes: [] }, change.id, new Date().toISOString())));
    if (error && !taken(error)) throw new Error("plan change");
  }
  // One active plan per lifter is a unique index: the old one goes off first.
  if (current) ok(await db.from("plan").update({ active: false }).eq("id", current.id));
  const { error } = await db.from("plan").update({ active: true }).eq("id", change.id);
  if (error && !taken(error)) throw new Error("plan change");
  return !error;
}

/** Deletes the new plan and brings the old one back. False when the new plan was written since it was read. */
async function removePlan(db: Db, change: CoachChange, plans: readonly Plan[]): Promise<boolean> {
  const made = plans.find((p) => p.id === change.id);
  if (made && !ok<unknown[]>(await db.from("plan").delete().eq("id", made.id).eq("updated_at", made.updatedAt).select("id")).length) return false;
  const back = previousActiveOf(change.before);
  if (back) {
    const { error } = await db.from("plan").update({ active: true }).eq("id", back);
    // Refused by the one-active-plan index: another plan was made active since, and that newer choice stays.
    if (error && !taken(error)) throw new Error("plan change");
  }
  return true;
}

const readPlans = async (db: Db): Promise<Plan[]> => ok<PlanRow[]>(await db.from("plan").select(PLAN_COLUMNS)).map(planFromRow);

/** Whether a change still marked as proposed is in the plans already: an accept that was cut off before its status was saved. */
export async function alreadyWritten(db: Db, change: CoachChange): Promise<boolean> {
  const plans = await readPlans(db);
  if (isNewPlan(change)) return plans.some((p) => p.id === change.id);
  const plan = plans.find((p) => p.id === change.planId);
  return !!plan && sameJson(plan.sessions, change.after) && !sameJson(plan.sessions, change.before);
}

/**
 * Writes an accepted (`proposed`) or undone (`applied`) plan change to the server. False, with
 * nothing written, when `changeRefusal` finds a reason against it. The content decides; the row's
 * `updated_at` only makes the write miss when another one got in between, and then it is all
 * checked again. Safe to repeat after a failure part of the way.
 */
export async function writePlanChange(db: Db, change: CoachChange): Promise<boolean> {
  for (let tries = 0; tries < 3; tries++) {
    const plans = await readPlans(db);
    if (changeRefusal(change, plans) !== null) return false;
    const plan = plans.find((p) => p.id === change.planId);
    if (plan ? await swapSessions(db, change, plan) : await (change.status === "proposed" ? addPlan(db, change, plans) : removePlan(db, change, plans))) return true;
  }
  throw new Error("plan change");
}
