import { useSyncExternalStore } from "react";
import { activate, PLAN_COLUMNS, planFromRow, planToRow, mergePlanRefresh, resolvePlanConflict, type Plan, type PlanRow } from "@barpath/core";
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
const uploading = new Map<string, number>();
const failed = new Set<string>();

function markUploading(ids: string[], delta: number) {
  for (const id of ids) {
    const count = (uploading.get(id) ?? 0) + delta;
    if (count) uploading.set(id, count);
    else uploading.delete(id);
  }
}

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

async function refreshPlans(id: string): Promise<Plan[] | null> {
  if (!supabase) return null;
  const before = plans;
  const { data, error: e } = await supabase.from("plan").select(PLAN_COLUMNS);
  if (userId !== id) return null;
  if (e) {
    fail("Couldn't load your plans. Check your connection and reload.");
    return null;
  }
  const server = (data as PlanRow[]).map(planFromRow);
  const protectedIds = new Set([...pending.keys(), ...uploading.keys(), ...failed]);
  set(mergePlanRefresh(before, plans, server, protectedIds));
  const retry = plans.filter((p) => failed.has(p.id) && !pending.has(p.id) && !uploading.has(p.id));
  if (retry.length) void saveRows(retry);
  return server;
}

export async function attachPlans(id: string) {
  userId = id;
  plans = [];
  error = null;
  emit();
  await refreshPlans(id);
}

export function detachPlans() {
  for (const timer of pending.values()) clearTimeout(timer);
  pending.clear();
  failed.clear();
  userId = null;
  set(readLocal());
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && userId) void refreshPlans(userId);
});
window.addEventListener("focus", () => {
  if (document.visibilityState === "visible" && userId) void refreshPlans(userId);
});

async function upload(changed: Plan[], activation = false, retry = true): Promise<void> {
  if (!supabase || !userId) return;
  const owner = userId;
  // Deactivations first: one active plan per user is enforced by a unique index.
  for (const p of [...changed].sort((a, b) => Number(a.active) - Number(b.active))) {
    const { error: e } = await supabase.from("plan").upsert(planToRow(p));
    if (userId !== owner) return;
    if (e) {
      if (e.code === "23505" && p.active && retry) {
        const server = await refreshPlans(owner);
        if (userId !== owner) return;
        if (server) {
          if (activation && server.some((plan) => plan.id === p.id)) {
            const next = activate(server, p.id);
            const changes = next.filter((plan, i) => plan.active !== server[i]!.active);
            set([...plans.filter((plan) => !next.some((row) => row.id === plan.id)), ...next.map((row) => {
              const local = plans.find((plan) => plan.id === row.id);
              return local && (pending.has(row.id) || uploading.has(row.id) || failed.has(row.id))
                ? { ...local, active: row.active } : row;
            })]);
            const retryRows = changes.map((row) => {
              const local = plans.find((plan) => plan.id === row.id);
              return local ? { ...local, active: row.active } : row;
            });
            const ids = retryRows.map((row) => row.id);
            markUploading(ids, 1);
            try { return await upload(retryRows, true, false); }
            finally { markUploading(ids, -1); }
          }
          if (!activation) {
            const local = plans.find((plan) => plan.id === p.id);
            if (!local) return;
            const resolved = resolvePlanConflict(local, server.find((plan) => plan.id === p.id));
            set(plans.map((plan) => plan.id === p.id ? resolved : plan));
            return upload([resolved], false, false);
          }
        }
      }
      for (const row of changed) failed.add(row.id);
      return fail("Couldn't save your plan. Your last change may be lost if you reload.");
    }
    if (!pending.has(p.id) && JSON.stringify(plans.find((row) => row.id === p.id)) === JSON.stringify(p)) failed.delete(p.id);
  }
  if (!failed.size) error = null;
  emit();
}

/** Settles once every save sent so far has finished. */
let saves: Promise<unknown> = Promise.resolve();

async function saveRows(changed: Plan[], activation = false) {
  const ids = changed.map((plan) => plan.id);
  markUploading(ids, 1);
  const save = upload(changed, activation);
  saves = Promise.allSettled([saves, save]);
  try { await save; }
  finally { markUploading(ids, -1); }
}

/** Sends the edits that still wait. False when one didn't reach the server. */
async function flushPlans(): Promise<boolean> {
  await saves;
  const unsent = plans.filter((p) => pending.has(p.id) || failed.has(p.id));
  for (const p of unsent) {
    clearTimeout(pending.get(p.id));
    pending.delete(p.id);
  }
  if (unsent.length) await saveRows(unsent);
  return !failed.size;
}

/**
 * Runs a write that goes straight to the server's plans: edits made here are sent first, so it sees
 * them, and the plans are loaded after. Throws when the edits or the write fail. `loaded` is false when only
 * the plans could not be read again: the write is done, and they come with the next look.
 */
export async function onServerPlans<T>(write: () => Promise<T>): Promise<{ result: T; loaded: boolean }> {
  if (!userId || !(await flushPlans())) throw new Error("unsent");
  let loaded = false;
  let result: T;
  try {
    result = await write();
  } finally {
    loaded = !!userId && (await refreshPlans(userId)) !== null;
  }
  return { result, loaded };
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
        void saveRows([latest]);
      }
    }, SAVE_DELAY),
  );
}

export function setActivePlan(id: string) {
  const next = activate(plans, id);
  const changed = next.filter((p, i) => p.active !== plans[i]!.active);
  set(next);
  if (userId) void saveRows(changed, true);
}

export async function deletePlan(id: string) {
  clearTimeout(pending.get(id));
  pending.delete(id);
  failed.delete(id);
  set(plans.filter((p) => p.id !== id));
  if (!userId || !supabase) return;
  const { error: e } = await supabase.from("plan").delete().eq("id", id);
  if (e) fail("Couldn't delete the plan on the server. Reload to see it again.");
}

export const usePlans = () => useSyncExternalStore(subscribe, () => plans);
export const getPlans = () => plans;
export const usePlansError = () => useSyncExternalStore(subscribe, () => error);
