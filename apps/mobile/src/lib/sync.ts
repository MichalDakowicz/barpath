import { fromRow, judgeWrite, SET_COLUMNS, settleBatch, splitBatch, toRow, type SetRow, type StoredSet } from "@barpath/core";
import { AppState } from "react-native";
import { detachSets, discardSets, dropSent, loadOutbox, parkOps, type QueuedOp, type SentSet } from "./db";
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
 * Upserts one set at a time after a batch was refused for a constraint, so one bad set can't
 * block the ones behind it. A skipped set the server won't take is dropped; a real set whose
 * workout is gone is resent without it; any other real set is parked, never deleted.
 */
async function upsertEach(batch: QueuedOp[], hasWorkout: (id: string) => boolean) {
  const r = { settled: [] as number[], dropped: [] as SentSet[], detached: [] as SentSet[], parked: [] as number[], ok: true };
  for (const q of batch) {
    if (q.op.kind !== "upsert") continue;
    const set = q.op.set;
    let { error } = await supabase.from("workout_set").upsert(toRow(set));
    let verdict = judgeWrite(set, error, !!set.workoutId && hasWorkout(set.workoutId));
    if (verdict === "detach") {
      ({ error } = await supabase.from("workout_set").upsert(toRow({ ...set, workoutId: undefined })));
      verdict = judgeWrite({ ...set, workoutId: undefined }, error, false);
      if (verdict === "sent") r.detached.push({ id: set.id, seq: q.seq });
    }
    if (verdict === "transient") return { ...r, ok: false };
    if (verdict === "park") {
      console.warn(`Parked set ${set.id}: server refused it (${error?.code})`);
      r.parked.push(q.seq);
      continue;
    }
    if (verdict === "drop") {
      console.warn(`Dropped skipped set ${set.id}: server refused it (${error?.code})`);
      r.dropped.push({ id: set.id, seq: q.seq });
    }
    r.settled.push(q.seq);
  }
  return r;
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
  hasWorkout: (id: string) => boolean,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let current: Promise<void> = Promise.resolve();

  function flushSoon(delay = 800) {
    clearTimeout(timer);
    // Chained, so drain() waits for a flush still running instead of seeing a no-op one.
    if (AppState.currentState === "active") timer = setTimeout(() => (current = current.catch(() => {}).then(flush)), delay);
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
    let dropped: SentSet[] = [];
    let detached: SentSet[] = [];
    let parked: number[] = [];
    try {
      // Rows the sets point at (their workout) must reach the server first.
      ok = await before();
      if (ok && upserts.length) {
        const { error } = await supabase.from("workout_set").upsert(upserts);
        const result = settleBatch(batch, error);
        ({ settled, ok } = result);
        if (result.refused) ({ settled, dropped, detached, parked, ok } = await upsertEach(batch, hasWorkout));
      }
      if (ok && deletes.length) {
        ok = !(await supabase.from("workout_set").delete().in("id", deletes)).error;
        if (ok) settled = [...settled, ...batch.filter((q) => q.op.kind === "delete").map((q) => q.seq)];
      }
    } catch {
      ok = false;
    } finally {
      running = false;
    }

    parkOps(parked);
    const gone = discardSets(owner, dropped);
    const standalone = detachSets(owner, detached);
    if (gone.length || standalone.length) afterRefused(gone, standalone);
    dropSent(settled);
    if (!ok) {
      onStatus("offline");
      return flushSoon(RETRY_MS);
    }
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
