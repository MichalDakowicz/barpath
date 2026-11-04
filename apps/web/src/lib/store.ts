import { useSyncExternalStore } from "react";
import type { LoggedSet } from "@barpath/core";
import { supabase } from "./supabase";

// Local-first set log. Every change lands in localStorage immediately and, when signed in,
// goes into an outbox that is pushed to Supabase in batches.

export interface StoredSet extends LoggedSet {
  id: string;
}

type Op = { kind: "upsert"; set: StoredSet } | { kind: "delete"; id: string };

interface Row {
  id: string;
  exercise_id: string;
  weight: number | string;
  reps: number;
  rpe: number | string | null;
  performed_at: string;
}

const LOCAL = "local";
const setsKey = (owner: string) => (owner === LOCAL ? "barpath.sets.v1" : `barpath.sets.${owner}`);
const outboxKey = (owner: string) => `barpath.outbox.${owner}`;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: in-memory state still works for this tab
  }
}

const sortByTime = (a: StoredSet, b: StoredSet) => a.at.localeCompare(b.at);

/** Older local-mode data had no ids. */
function withIds(sets: LoggedSet[]): StoredSet[] {
  return sets.map((s) => ("id" in s && typeof s.id === "string" ? (s as StoredSet) : { ...s, id: crypto.randomUUID() }));
}

let owner = LOCAL;
let sets: StoredSet[] = withIds(readJson<LoggedSet[]>(setsKey(LOCAL), []));
writeJson(setsKey(LOCAL), sets);
let outbox: Op[] = [];
let syncing = false;
let status: "local" | "syncing" | "synced" | "offline" = "local";
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function commit(next: StoredSet[]) {
  sets = next.sort(sortByTime);
  writeJson(setsKey(owner), sets);
  emit();
}

function enqueue(op: Op) {
  if (owner === LOCAL) return;
  outbox = [...outbox.filter((o) => (o.kind === "upsert" ? o.set.id : o.id) !== (op.kind === "upsert" ? op.set.id : op.id)), op];
  writeJson(outboxKey(owner), outbox);
  scheduleFlush();
}

const toRow = (s: StoredSet) => ({
  id: s.id,
  exercise_id: s.exerciseId,
  weight: s.weight,
  reps: s.reps,
  rpe: s.rpe ?? null,
  performed_at: s.at,
});

const fromRow = (r: Row): StoredSet => ({
  id: r.id,
  exerciseId: r.exercise_id,
  weight: Number(r.weight),
  reps: r.reps,
  rpe: r.rpe === null ? undefined : Number(r.rpe),
  at: r.performed_at,
});

let flushTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleFlush(delay = 800) {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => void flush(), delay);
}

async function flush() {
  if (!supabase || owner === LOCAL || syncing || outbox.length === 0) return;
  syncing = true;
  const batch = outbox;
  const upserts = batch.flatMap((o) => (o.kind === "upsert" ? [toRow(o.set)] : []));
  const deletes = batch.flatMap((o) => (o.kind === "delete" ? [o.id] : []));
  try {
    if (upserts.length) {
      const { error } = await supabase.from("workout_set").upsert(upserts);
      if (error) throw error;
    }
    if (deletes.length) {
      const { error } = await supabase.from("workout_set").delete().in("id", deletes);
      if (error) throw error;
    }
    // Keep ops queued while the request was in flight.
    outbox = outbox.filter((o) => !batch.includes(o));
    writeJson(outboxKey(owner), outbox);
    status = outbox.length ? "syncing" : "synced";
  } catch {
    status = "offline";
    scheduleFlush(15000);
  } finally {
    syncing = false;
    emit();
    if (outbox.length && status !== "offline") scheduleFlush(0);
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => scheduleFlush(0));
}

/**
 * Switch the store to a signed-in user: load their cache, pull from the server,
 * and carry over anything logged in local mode before the first sign-in.
 */
export async function attachUser(userId: string) {
  if (owner === userId) return;
  const localSets = owner === LOCAL ? sets : [];
  owner = userId;
  outbox = readJson<Op[]>(outboxKey(userId), []);
  sets = readJson<StoredSet[]>(setsKey(userId), []);
  status = "syncing";
  emit();

  if (localSets.length && !readJson(`barpath.imported.${userId}`, false)) {
    const known = new Set(sets.map((s) => s.id));
    for (const s of localSets) if (!known.has(s.id)) enqueue({ kind: "upsert", set: s });
    writeJson(`barpath.imported.${userId}`, true);
  }

  if (!supabase) return;
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("workout_set")
      .select("id, exercise_id, weight, reps, rpe, performed_at")
      .order("performed_at")
      .range(from, from + 999);
    if (error) {
      status = "offline";
      emit();
      scheduleFlush(15000);
      return;
    }
    rows.push(...(data as Row[]));
    if (data.length < 1000) break;
  }

  // Server is the truth, except for changes still waiting in the outbox.
  const byId = new Map(rows.map((r) => [r.id, fromRow(r)]));
  for (const op of outbox) {
    if (op.kind === "upsert") byId.set(op.set.id, op.set);
    else byId.delete(op.id);
  }
  commit([...byId.values()]);
  status = outbox.length ? "syncing" : "synced";
  emit();
  scheduleFlush(0);
}

export function detachUser() {
  owner = LOCAL;
  outbox = [];
  status = "local";
  commit(withIds(readJson<LoggedSet[]>(setsKey(LOCAL), [])));
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useSets(): StoredSet[] {
  return useSyncExternalStore(subscribe, () => sets);
}

export function useSyncStatus() {
  return useSyncExternalStore(subscribe, () => status);
}

export const getSets = () => sets;

export function addSet(set: LoggedSet) {
  const stored = { ...set, id: crypto.randomUUID() };
  commit([...sets, stored]);
  enqueue({ kind: "upsert", set: stored });
}

export function removeSet(id: string) {
  commit(sets.filter((s) => s.id !== id));
  enqueue({ kind: "delete", id });
}

/** Local mode only: wipe the browser copy. Signed-in data is managed per set. */
export function clearLocalSets() {
  if (owner !== LOCAL) return;
  commit([]);
}

/** Eight weeks of plausible history so the screens have something to show. */
export function loadSample() {
  const out: StoredSet[] = [];
  const base: Record<string, number> = { squat: 120, bench: 85, deadlift: 150, ohp: 52.5 };
  const start = Date.now() - 56 * 864e5;
  for (let week = 0; week < 8; week++) {
    for (const [id, w] of Object.entries(base)) {
      const day = new Date(start + (week * 7 + (id.length % 3)) * 864e5);
      const top = w + week * (id === "ohp" ? 1.25 : 2.5);
      const reps = week === 7 && id === "squat" ? 1 : 5 - (week % 3);
      const weight = week === 7 && id === "squat" ? top + 15 : top;
      [0, 1, 2].forEach((i) =>
        out.push({
          id: crypto.randomUUID(),
          exerciseId: id,
          weight: weight - i * 5,
          reps: reps + i,
          rpe: 8 + (i === 0 ? 0.5 : 0),
          at: new Date(day.getTime() + i * 3e5).toISOString(),
        }),
      );
    }
  }
  commit([...sets, ...out]);
  for (const s of out) enqueue({ kind: "upsert", set: s });
}
