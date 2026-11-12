import { fromRow, SET_COLUMNS, refusedSetAction, splitBatch, toRow, writeOutcome, type SetRow, type StoredSet } from "@barpath/core";
import { AppState } from "react-native";
import { detachSets, discardSets, dropSent, loadOutbox, type QueuedOp } from "./db";
import { supabase } from "./supabase";

export type SyncStatus = "syncing" | "synced" | "offline";

export const RETRY_MS = 15_000;

/** All of the user's sets on the server, or null when it can't be reached. */
export async function pullSets(): Promise<StoredSet[] | null> {
  const rows: SetRow[] = [];
  try {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("workout_set").select(SET_COLUMNS).order("performed_at").range(from, from + 999);
      if (error) return null;
      rows.push(...(data as SetRow[]));
      if (data.length < 1000) break;
    }
  } catch {
    return null;
  }
  return rows.map(fromRow);
}

/**
 * Upserts one set at a time after a batch was refused for a constraint. Sets the server will
 * never accept (e.g. their workout is gone) are dropped so they can't block the ones behind
 * them, except real sets refused over their workout: those are resent without it. Returns the
 settled outbox seqs, the dropped and detached set ids and whether the rest can go on.
 */
async function upsertEach(batch: QueuedOp[]) {
  const settled: number[] = [];
  const dropped: string[] = [];
  const detached: string[] = [];
  for (const q of batch) {
    if (q.op.kind !== "upsert") continue;
    const set = q.op.set;
    let { error } = await supabase.from("workout_set").upsert(toRow(set));
    let outcome = writeOutcome(error);
    if (outcome === "permanent" && refusedSetAction(set, error?.code) === "detach") {
      ({ error } = await supabase.from("workout_set").upsert(toRow({ ...set, workoutId: undefined })));
      const retried = writeOutcome(error);
      if (retried === "sent") detached.push(set.id);
      outcome = retried;
    }
    if (outcome === "transient") return { settled, dropped, detached, ok: false };
    if (outcome === "permanent") {
      console.warn(`Dropped set ${set.id}: server refused it (${error?.code})`);
      dropped.push(set.id);
    }
    settled.push(q.seq);
  }
  return { settled, dropped, detached, ok: true };
}

/**
 * Pushes the outbox in batches. Runs only while the app is in the foreground: timers are
 * cleared on background and a flush is tried again when the app comes back.
 */
export function startSync(
  getOwner: () => string | null,
  onStatus: (s: SyncStatus) => void,
  before: () => Promise<boolean>,
  afterDeletes: () => void,
  afterRefused: (dropped: string[], detached: string[]) => void,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let current: Promise<void> = Promise.resolve();

  function flushSoon(delay = 800) {
    clearTimeout(timer);
    if (AppState.currentState === "active") timer = setTimeout(() => (current = flush()), delay);
  }

  async function flush() {
    const owner = getOwner();
    if (!owner || running) return;
    const batch = loadOutbox(owner);
    if (!batch.length) return onStatus("synced");

    running = true;
    onStatus("syncing");
    const { upserts, deletes } = splitBatch(batch.map((q) => q.op));
    let ok = true;
    // Ops done even if the rest of the flush fails: sent, or refused for good.
    let settled: number[] = [];
    let dropped: string[] = [];
    let detached: string[] = [];
    try {
      // Rows the sets point at (their workout) must reach the server first.
      ok = await before();
      if (ok && upserts.length) {
        const { error } = await supabase.from("workout_set").upsert(upserts);
        if (error && writeOutcome(error) === "permanent") {
          ({ settled, dropped, detached, ok } = await upsertEach(batch));
        } else {
          ok = !error;
          settled = batch.filter((q) => q.op.kind === "upsert").map((q) => q.seq);
        }
      }
      if (ok && deletes.length) ok = !(await supabase.from("workout_set").delete().in("id", deletes)).error;
    } catch {
      ok = false;
    } finally {
      running = false;
    }

    if (dropped.length || detached.length) {
      discardSets(owner, dropped);
      detachSets(owner, detached);
      afterRefused(dropped, detached);
    }
    if (!ok) {
      dropSent(settled);
      onStatus("offline");
      return flushSoon(RETRY_MS);
    }
    dropSent(batch.map((q) => q.seq));
    if (deletes.length) afterDeletes();
    if (loadOutbox(owner, 1).length) flushSoon(0);
    else onStatus("synced");
  }

  AppState.addEventListener("change", (state) => {
    if (state === "active") flushSoon(0);
    else clearTimeout(timer);
  });

  /** Resolves once a flush already in flight has finished. */
  const drain = () => current;

  return { flushSoon, drain };
}
