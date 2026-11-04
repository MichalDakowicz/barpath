import { activate, PLAN_COLUMNS, planFromRow, planToRow, type Plan, type PlanRow } from "@barpath/core";
import { createDocStore } from "./docs";

// The signed-in user's plans. Deactivations are pushed first, for the one-active-plan index.

const store = createDocStore<Plan, PlanRow>({
  table: "plan",
  columns: PLAN_COLUMNS,
  fromRow: planFromRow,
  toRow: planToRow,
  pushOrder: (a, b) => Number(a.active) - Number(b.active),
});

export const attachPlans = store.attach;
export const detachPlans = store.detach;
export const usePlans = store.use;
export const deletePlan = store.remove;

export function savePlan(plan: Plan) {
  store.save([{ ...plan, updatedAt: new Date().toISOString() }]);
}

/** Make a plan the active one; the others that were active switch off. */
export function setActivePlan(id: string) {
  const plans = store.get();
  const now = new Date().toISOString();
  store.save(
    activate(plans, id)
      .filter((p, i) => p.active !== plans[i]!.active)
      .map((p) => ({ ...p, updatedAt: now })),
  );
}
