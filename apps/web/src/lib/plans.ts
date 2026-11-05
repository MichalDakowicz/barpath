import { useSyncExternalStore } from "react";
import { activate, PLAN_COLUMNS, planFromRow, planToRow, type Plan, type PlanRow } from "@barpath/core";
import { supabase } from "./supabase";

// Plans for the web builder. Signed in: edits show at once and are saved to Supabase after a
// short pause, so typing doesn't send a request per key. Local mode: kept in localStorage.

const LOCAL_KEY = "barpath.plans.local";
const SAVE_DELAY = 600;

let userId: string | null = null;
let plans: Plan[] = readLocal();
let error: string | null = null;
const listeners = new Set<() => void>();
const pending = new Map<string, ReturnType<typeof setTimeout>>();

function readLocal(): Plan[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]") as Plan[];
  } catch {
    return [];
  }
}

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

function set(next: Plan[]) {
  plans = next;
  if (!userId) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    } catch {
      // storage blocked: keep plans for this tab
    }
  }
  emit();
}

function fail(message: string) {
  error = message;
  emit();
}

export async function attachPlans(id: string) {
  userId = id;
  plans = [];
  error = null;
  emit();
  if (!supabase) return;
  const { data, error: e } = await supabase.from("plan").select(PLAN_COLUMNS);
  if (userId !== id) return;
  if (e) return fail("Couldn't load your plans. Check your connection and reload.");
  set((data as PlanRow[]).map(planFromRow));
}

export function detachPlans() {
  userId = null;
  set(readLocal());
}

async function upload(changed: Plan[]) {
  if (!supabase) return;
  // Deactivations first: one active plan per user is enforced by a unique index.
  for (const p of [...changed].sort((a, b) => Number(a.active) - Number(b.active))) {
    const { error: e } = await supabase.from("plan").upsert(planToRow(p));
    if (e) return fail("Couldn't save your plan. Your last change may be lost if you reload.");
  }
  error = null;
  emit();
}

/** Show the edit now; save it once typing pauses. */
export function savePlan(plan: Plan) {
  const next = { ...plan, updatedAt: new Date().toISOString() };
  set(plans.some((p) => p.id === plan.id) ? plans.map((p) => (p.id === plan.id ? next : p)) : [...plans, next]);
  if (!userId) return;
  clearTimeout(pending.get(plan.id));
  pending.set(
    plan.id,
    setTimeout(() => {
      pending.delete(plan.id);
      const latest = plans.find((p) => p.id === plan.id);
      if (latest) void upload([latest]);
    }, SAVE_DELAY),
  );
}

export function setActivePlan(id: string) {
  const next = activate(plans, id);
  const changed = next.filter((p, i) => p.active !== plans[i]!.active);
  set(next);
  if (userId) void upload(changed);
}

export async function deletePlan(id: string) {
  clearTimeout(pending.get(id));
  pending.delete(id);
  set(plans.filter((p) => p.id !== id));
  if (!userId || !supabase) return;
  const { error: e } = await supabase.from("plan").delete().eq("id", id);
  if (e) fail("Couldn't delete the plan on the server. Reload to see it again.");
}

export const usePlans = () => useSyncExternalStore(subscribe, () => plans);
export const getPlans = () => plans;
export const usePlansError = () => useSyncExternalStore(subscribe, () => error);
