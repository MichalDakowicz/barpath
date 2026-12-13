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
const uploading = new Set<string>();
let revision = 0;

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
  revision++;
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

async function refreshPlans(id: string): Promise<Plan[] | null> {
  if (!supabase) return null;
  const before = revision;
  const { data, error: e } = await supabase.from("plan").select(PLAN_COLUMNS);
  if (userId !== id) return null;
  if (e) {
    fail("Couldn't load your plans. Check your connection and reload.");
    return null;
  }
  const server = (data as PlanRow[]).map(planFromRow);
  // Never replace edits made while the request was in flight, or waiting to be saved.
  if (revision === before) {
    const unsaved = plans.filter((p) => pending.has(p.id) || uploading.has(p.id));
    const ids = new Set(unsaved.map((p) => p.id));
    set([...server.filter((p) => !ids.has(p.id)), ...unsaved]);
  }
  return server;
}

export async function attachPlans(id: string) {
  userId = id;
  plans = [];
  revision++;
  error = null;
  emit();
  await refreshPlans(id);
}

export function detachPlans() {
  for (const timer of pending.values()) clearTimeout(timer);
  pending.clear();
  userId = null;
  set(readLocal());
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && userId) void refreshPlans(userId);
});
window.addEventListener("focus", () => {
  if (document.visibilityState === "visible" && userId) void refreshPlans(userId);
});

async function upload(changed: Plan[], retryActivation = true) {
  if (!supabase) return;
  // Deactivations first: one active plan per user is enforced by a unique index.
  for (const p of [...changed].sort((a, b) => Number(a.active) - Number(b.active))) {
    const { error: e } = await supabase.from("plan").upsert(planToRow(p));
    if (e) {
      if (e.code === "23505" && p.active && retryActivation && userId) {
        const server = await refreshPlans(userId);
        if (server?.some((plan) => plan.id === p.id)) {
          const next = activate(server, p.id);
          const retry = next.filter((plan, i) => plan.active !== server[i]!.active)
            .map((plan) => plan.id === p.id && uploading.has(p.id) ? { ...p, active: true } : plan);
          const unsavedNew = plans.filter((plan) => !server.some((row) => row.id === plan.id) && (pending.has(plan.id) || uploading.has(plan.id)));
          set([...next.map((plan) => {
            const local = plans.find((item) => item.id === plan.id);
            return local && (pending.has(plan.id) || uploading.has(plan.id)) ? { ...local, active: plan.active } : plan;
          }), ...unsavedNew]);
          return upload(retry, false);
        }
      }
      return fail("Couldn't save your plan. Your last change may be lost if you reload.");
    }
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
      if (latest) {
        uploading.add(latest.id);
        void upload([latest]).finally(() => uploading.delete(latest.id));
      }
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
