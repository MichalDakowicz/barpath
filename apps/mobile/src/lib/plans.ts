import { activate, PLAN_COLUMNS, planFromRow, planToRow, type Plan, type PlanRow } from "@barpath/core";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { deletePlanLocal, loadDirtyPlans, loadPlans, planSent, replacePlans, savePlanLocal } from "./db";
import { supabase } from "./supabase";
import { RETRY_MS } from "./sync";

// The signed-in user's plans: saved on the device on every edit, pushed to Supabase in the
// background. Pushes and pulls never overlap, so a pull can't overwrite an edit mid-send.

let owner: string | null = null;
let plans: Plan[] = [];
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

let busy = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function schedule(delay: number) {
  clearTimeout(timer);
  if (AppState.currentState === "active") timer = setTimeout(() => void syncPlans(), delay);
}

AppState.addEventListener("change", (state) => {
  if (state === "active") schedule(0);
  else clearTimeout(timer);
});

/** Push local changes (deactivations first, for the one-active-plan index), then pull. */
async function syncPlans() {
  const user = owner;
  if (!user || busy) return;
  busy = true;
  let ok = true;
  try {
    const dirty = loadDirtyPlans(user).sort((a, b) => Number(a.plan.active) - Number(b.plan.active));
    for (const d of dirty) {
      const { error } = d.deleted
        ? await supabase.from("plan").delete().eq("id", d.plan.id)
        : await supabase.from("plan").upsert(planToRow(d.plan));
      if (error) {
        ok = false;
        break;
      }
      planSent(d.plan.id, d.data, d.deleted);
    }
    if (ok) {
      const { data, error } = await supabase.from("plan").select(PLAN_COLUMNS);
      ok = !error;
      if (data && owner === user) {
        replacePlans(user, (data as PlanRow[]).map(planFromRow));
        plans = loadPlans(user);
        emit();
      }
    }
  } catch {
    ok = false;
  } finally {
    busy = false;
  }
  if (!ok) schedule(RETRY_MS);
  else if (owner === user && loadDirtyPlans(user).length) schedule(0);
}

export function attachPlans(userId: string) {
  if (owner === userId) return;
  owner = userId;
  plans = loadPlans(userId);
  emit();
  schedule(0);
}

export function detachPlans() {
  owner = null;
  plans = [];
  emit();
}

function commit(changed: Plan[]) {
  if (!owner) throw new Error("No signed-in user");
  const now = new Date().toISOString();
  for (const p of changed) savePlanLocal(owner, { ...p, updatedAt: now });
  plans = loadPlans(owner);
  emit();
  schedule(800);
}

export function savePlan(plan: Plan) {
  commit([plan]);
}

/** Make a plan the active one; the others that were active switch off. */
export function setActivePlan(id: string) {
  commit(activate(plans, id).filter((p, i) => p.active !== plans[i]!.active));
}

export function deletePlan(id: string) {
  if (!owner) return;
  deletePlanLocal(owner, id);
  plans = loadPlans(owner);
  emit();
  schedule(0);
}

export function usePlans(): Plan[] {
  return useSyncExternalStore(subscribe, () => plans);
}
