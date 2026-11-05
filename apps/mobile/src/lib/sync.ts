import { fromRow, SET_COLUMNS, splitBatch, type SetRow, type StoredSet } from "@barpath/core";
import { AppState } from "react-native";
import { dropSent, loadOutbox } from "./db";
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
 * Pushes the outbox in batches. Runs only while the app is in the foreground: timers are
 * cleared on background and a flush is tried again when the app comes back.
 */
export function startSync(
  getOwner: () => string | null,
  onStatus: (s: SyncStatus) => void,
  before: () => Promise<boolean>,
  afterDeletes: () => void,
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
    try {
      // Rows the sets point at (their workout) must reach the server first.
      ok = await before();
      if (ok && upserts.length) ok = !(await supabase.from("workout_set").upsert(upserts)).error;
      if (ok && deletes.length) ok = !(await supabase.from("workout_set").delete().in("id", deletes)).error;
    } catch {
      ok = false;
    } finally {
      running = false;
    }

    if (!ok) {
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
