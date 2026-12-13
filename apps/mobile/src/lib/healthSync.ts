import { dailyMetrics, HEALTH_TYPES, healthReadWindow, keepHealthRows, shouldSyncHealth, type HealthType, type SyncReason } from "@barpath/core";
import { getGrantedPermissions, initialize } from "react-native-health-connect";
import { scheduleHealthTask } from "./healthBackground";
import { HC_TYPE, readHealth } from "./healthRead";
import { bumpGeneration, getGeneration, getHealthState, setHealthState, UNLINKED, type HealthState } from "./healthState";
import { syncReadinessAfterHealth } from "./readinessData";
import { supabase } from "./supabase";

export type SyncResult = "synced" | "skipped" | "failed";

const CHUNK = 500;
let inFlight: { generation: number; promise: Promise<SyncResult> } | null = null;

/** The read permissions Health Connect says are granted, and whether background reads are among them. */
export async function grantedHealth() {
  const all = await getGrantedPermissions();
  const types = HEALTH_TYPES.filter((t) => all.some((p) => p.accessType === "read" && p.recordType === HC_TYPE[t]));
  return { types, background: all.some((p) => p.recordType === "BackgroundAccessPermission") };
}

/** Forgets the link and cancels the daily task. Runs started before it can no longer write anything. */
export async function resetHealth() {
  bumpGeneration();
  setHealthState(UNLINKED);
  await scheduleHealthTask(false);
}

async function run(reason: SyncReason, generation: number): Promise<SyncResult> {
  const before = getHealthState();
  const now = new Date();
  if (!before.connected || !shouldSyncHealth(before.lastAttempt, now, reason)) return "skipped";
  // A change of link or account while this runs: write nothing more.
  const live = () => generation === getGeneration();
  const commit = (patch: Partial<HealthState>) => live() && (setHealthState(patch), true);
  try {
    const session = (await supabase.auth.getSession()).data.session;
    if (!session || session.user.id !== before.owner || !live()) return "skipped";
    commit({ syncing: true, lastAttempt: now.toISOString() });
    await initialize();
    const granted = await grantedHealth();
    if (!live()) return "skipped";
    if (!granted.types.length) {
      // Every permission was taken away in Health Connect: treat it as a disconnect, quietly.
      await resetHealth();
      return "skipped";
    }
    // Idempotent, so a registration that failed earlier is retried on every run.
    await scheduleHealthTask(granted.background);
    if (granted.background !== before.background) commit({ background: granted.background });

    const from: Partial<Record<HealthType, Date>> = {};
    for (const t of granted.types) from[t] = healthReadWindow(before.typeSync[t] ?? null, now).from;
    const read = await readHealth(from, now);
    const done: Partial<Record<HealthType, Date>> = Object.fromEntries([...read.ok].map((t) => [t, from[t]]));
    const rows = keepHealthRows(dailyMetrics(read.records), done).map((m) => ({ owner: session.user.id, ...m }));
    let uploaded = true;
    for (let i = 0; i < rows.length && uploaded && live(); i += CHUNK) {
      const { error } = await supabase.from("metric_sample").upsert(rows.slice(i, i + CHUNK), { onConflict: "owner,kind,source,device,day" });
      uploaded = !error;
    }
    if (uploaded && rows.length && live()) await syncReadinessAfterHealth(session.user.id, now, live);
    const whole = uploaded && read.ok.size === read.attempted.size;
    const typeSync = { ...getHealthState().typeSync };
    if (uploaded) for (const t of read.ok) typeSync[t] = now.toISOString();
    commit({ typeSync, lastFailed: !whole, ...(whole ? { lastSync: now.toISOString() } : {}), sources: read.sources.length ? read.sources : before.sources });
    return whole ? "synced" : "failed";
  } catch {
    commit({ lastFailed: true });
    return "failed";
  } finally {
    commit({ syncing: false });
  }
}

/**
 * Reads Health Connect and upserts the daily rows. One read at a time; opening the app is throttled to
 * once an hour after the last attempt. Each record type keeps its own last-sync, so a type that fails
 * is read again from where it left off. A run that started before a reconnect, sign-out or account
 * change is never reused or written back. Never throws.
 */
export function syncHealth(reason: SyncReason): Promise<SyncResult> {
  const generation = getGeneration();
  if (inFlight?.generation === generation) return inFlight.promise;
  const mine = { generation, promise: run(reason, generation) };
  inFlight = mine;
  void mine.promise.finally(() => {
    if (inFlight === mine) inFlight = null;
  });
  return mine.promise;
}
