import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { deleteDocLocal, docSent, loadDirtyDocs, loadDocs, replaceDocs, saveDocLocal, type DocTable } from "./db";
import { supabase } from "./supabase";
import { RETRY_MS } from "./sync";
import { resolvePlanConflict } from "@barpath/core";

// A synced list of JSON docs (plans, workouts): saved on the device on every edit, pushed to
// Supabase in the background. Pushes and pulls never overlap, so a pull can't overwrite an
// edit mid-send.

interface DocStoreOptions<T, R> {
  table: DocTable;
  columns: string;
  fromRow: (r: R) => T;
  toRow: (d: T) => object;
  /** Order to push changed docs in, when the server cares (e.g. a unique index). */
  pushOrder?: (a: T, b: T) => number;
  /** Whether the doc's parent is gone on this device: a doc the server refuses for a missing parent is then dropped, not retried forever. */
  orphaned?: (d: T) => boolean;
  /** What to send instead of a doc the server refused, when that can help; null to keep the doc and try again later. */
  repair?: (d: T, error: { code?: string; message?: string }) => T | null;
  /** Columns of a unique index besides the id (e.g. "owner,day"): pushes upsert on them, so a doc made on another device for the same key replaces it instead of failing. */
  onConflict?: string;
  /** The doc's value for that unique key; a pulled doc never sits beside an unsent local one with the same key. */
  uniqueKey?: (d: T) => string;
}

export function createDocStore<T extends { id: string }, R>({ table, columns, fromRow, toRow, pushOrder, orphaned, repair, onConflict, uniqueKey }: DocStoreOptions<T, R>) {
  let owner: string | null = null;
  let docs: T[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  const emit = () => listeners.forEach((l) => l());
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };

  function schedule(delay: number) {
    clearTimeout(timer);
    if (AppState.currentState === "active") timer = setTimeout(() => void sync(), delay);
  }

  AppState.addEventListener("change", (state) => {
    if (state === "active") schedule(0);
    else clearTimeout(timer);
  });

  /** Send local changes. Resolves false when something is still unsent. */
  async function push(): Promise<boolean> {
    const user = owner;
    if (!user) return true;
    const dirty = loadDirtyDocs<T>(table, user);
    if (pushOrder) dirty.sort((a, b) => pushOrder(a.doc, b.doc));
    let dropped = false;
    for (const d of dirty) {
      const { error } = d.deleted
        ? await supabase.from(table).delete().eq("id", d.doc.id)
        : await supabase.from(table).upsert(toRow(d.doc), onConflict ? { onConflict } : undefined);
      if (error) {
        if (table === "plan" && !d.deleted && error.code === "23505" && error.message.includes("plan_one_active_idx")) {
          const { data, error: pullError } = await supabase.from(table).select(columns);
          if (pullError || !data || owner !== user) return false;
          const serverDocs = (data as R[]).map(fromRow);
          const current = loadDirtyDocs<T>(table, user).find((row) => row.doc.id === d.doc.id);
          if (current && !current.deleted) {
            type PlanDoc = T & { active: boolean; updatedAt: string };
            const resolved = resolvePlanConflict(current.doc as PlanDoc, serverDocs.find((doc) => doc.id === d.doc.id) as PlanDoc | undefined);
            saveDocLocal(table, user, resolved);
          }
          replaceDocs(table, user, serverDocs, uniqueKey);
          docs = loadDocs<T>(table, user);
          emit();
          // Resume on the next pass with the resolved row; do not retry the stale snapshot.
          return true;
        }
        const repaired = d.deleted ? null : repair?.(d.doc, error);
        if (repaired && owner === user) {
          // Edited while it was being sent: the next round repairs the newer doc.
          if (loadDirtyDocs<T>(table, user).some((row) => row.data === d.data && !row.deleted)) saveDocLocal(table, user, repaired);
          docs = loadDocs<T>(table, user);
          emit();
          return push();
        }
        if (error.code !== "23503" || d.deleted || !orphaned?.(d.doc)) return false;
        deleteDocLocal(table, user, d.doc.id);
        docSent(table, d.doc.id, d.data, true);
        dropped = true;
        continue;
      }
      docSent(table, d.doc.id, d.data, d.deleted);
      pushes++;
    }
    if (dropped && owner === user) {
      docs = loadDocs<T>(table, user);
      emit();
    }
    return true;
  }

  // One push at a time; a flush joins a push already running instead of starting another.
  let pushing: Promise<boolean> | null = null;
  let pushes = 0;
  const pushOnce = () =>
    (pushing ??= push()
      .catch(() => false)
      .finally(() => {
        pushing = null;
      }));

  // One pass at a time; a caller during one gets that pass.
  let syncing: Promise<boolean> | null = null;
  const sync = () => (syncing ??= pass().finally(() => (syncing = null)));

  /** Push, then pull. Resolves false when the server couldn't be reached. */
  async function pass(): Promise<boolean> {
    const user = owner;
    if (!user) return false;
    let ok = false;
    try {
      ok = await pushOnce();
      if (ok) {
        const before = pushes;
        const { data, error } = await supabase.from(table).select(columns);
        ok = !error;
        // A flush sent docs mid-pull, so the snapshot may miss them: pull again instead.
        if (pushes !== before) schedule(0);
        else if (data && owner === user) {
          replaceDocs(table, user, (data as R[]).map(fromRow), uniqueKey);
          docs = loadDocs<T>(table, user);
          emit();
        }
      }
    } catch {
      ok = false;
    }
    if (!ok) schedule(RETRY_MS);
    else if (owner === user && loadDirtyDocs(table, user).length) schedule(0);
    return ok;
  }

  return {
    attach(userId: string) {
      if (owner === userId) return;
      owner = userId;
      docs = loadDocs<T>(table, userId);
      emit();
      schedule(0);
    },
    detach() {
      owner = null;
      docs = [];
      emit();
    },
    /** Push now, outside the usual schedule; for writes that other rows depend on. Resolves false when something is unsent. */
    flush: async () => {
      const ok = await pushOnce();
      // Joined a push that began before the caller's save: send what it missed.
      return ok && owner && loadDirtyDocs(table, owner).length ? pushOnce() : ok;
    },
    /** Pull again and wait for it, after a write that went straight to the server. A pull already under way may be too old, so it doesn't count. */
    pull: async () => {
      await syncing;
      return sync();
    },
    /** Pull again now, for when the server changed docs as a side effect of another write. */
    refresh: () => schedule(0),
    save(changed: T[]) {
      if (!owner) throw new Error("No signed-in user");
      for (const d of changed) saveDocLocal(table, owner, d);
      docs = loadDocs<T>(table, owner);
      emit();
      schedule(800);
    },
    remove(id: string) {
      if (!owner) return;
      deleteDocLocal(table, owner, id);
      docs = loadDocs<T>(table, owner);
      emit();
      schedule(0);
    },
    get: () => docs,
    use: () => useSyncExternalStore(subscribe, () => docs),
  };
}
