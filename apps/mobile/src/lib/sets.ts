import { mergeServer, type SetOp, type StoredSet } from "@barpath/core";
import { randomUUID } from "expo-crypto";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { applyLocal, loadOutbox, loadSets, replaceSets } from "./db";
import { pullSets, RETRY_MS, startSync, type SyncStatus } from "./sync";
import { flushWorkouts, refreshWorkouts, workoutExists } from "./workouts";

// The signed-in user's sets: an in-memory copy of the SQLite table for instant reads,
// written through on every change.

let owner: string | null = null;
let sets: StoredSet[] = [];
let status: SyncStatus = "syncing";
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

// Flushes wait while a pull is in flight: a set sent mid-pull would be missing from the
// snapshot and get dropped by the replace, so it stays in the outbox until the merge.
let pulling = false;

const sync = startSync(
  () => (pulling ? null : owner),
  (next) => {
    status = next;
    emit();
  },
  flushWorkouts,
  refreshWorkouts,
  (dropped, detached) => {
    sets = sets.filter((s) => !dropped.includes(s.id)).map((s) => (detached.includes(s.id) ? { ...s, workoutId: undefined } : s));
    emit();
  },
  workoutExists,
);

/** Load the user's sets from the device, then refresh them from the server in the background. */
export function attachUser(userId: string) {
  if (owner === userId) return;
  owner = userId;
  sets = loadSets(userId);
  emit();
  void refresh(userId);
}

/** Signed out: stop showing the user's sets. Their rows and outbox stay on the device. */
export function detachUser() {
  owner = null;
  sets = [];
  emit();
}

let pullPending = false;
let retry: ReturnType<typeof setTimeout> | undefined;

function retryPull() {
  clearTimeout(retry);
  if (AppState.currentState === "active") retry = setTimeout(() => owner && void refresh(owner), RETRY_MS);
}

// A failed pull retries while the app is open and right away when it comes back to the foreground.
AppState.addEventListener("change", (state) => {
  if (state !== "active") clearTimeout(retry);
  else if (pullPending && owner) void refresh(owner);
});

async function refresh(userId: string) {
  if (pulling) return;
  clearTimeout(retry);
  pullPending = false;
  pulling = true;
  await sync.drain();
  const server = await pullSets();
  pulling = false;
  if (owner !== userId) return;
  if (!server) {
    pullPending = true;
    status = "offline";
    emit();
    return retryPull();
  }
  const merged = mergeServer(server, loadOutbox(userId, Number.MAX_SAFE_INTEGER, true).map((q) => q.op));
  replaceSets(userId, merged);
  sets = merged;
  emit();
  sync.flushSoon(0);
}

function change(op: SetOp, next: StoredSet[]) {
  if (!owner) throw new Error("No signed-in user");
  applyLocal(owner, op);
  sets = next;
  emit();
  sync.flushSoon();
}

export function addSet(set: Omit<StoredSet, "id">): StoredSet {
  const stored = { ...set, id: randomUUID() };
  change({ kind: "upsert", set: stored }, [...sets, stored].sort((a, b) => a.at.localeCompare(b.at)));
  return stored;
}

export function updateSet(set: StoredSet) {
  change({ kind: "upsert", set }, sets.map((s) => (s.id === set.id ? set : s)));
}

export function removeSet(id: string) {
  change({ kind: "delete", id }, sets.filter((s) => s.id !== id));
}

export function useSets(): StoredSet[] {
  return useSyncExternalStore(subscribe, () => sets);
}

export const getSets = () => sets;

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribe, () => status);
}
