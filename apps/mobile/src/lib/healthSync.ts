import { dailyMetrics, healthReadWindow, shouldSyncHealth, type SyncReason } from "@barpath/core";
import { getGrantedPermissions, initialize } from "react-native-health-connect";
import { scheduleHealthTask } from "./healthBackground";
import { READ_TYPES, readHealth, type ReadType } from "./healthRead";
import { getHealthState, setHealthState } from "./healthState";
import { supabase } from "./supabase";

export type SyncResult = "synced" | "skipped" | "failed";

const CHUNK = 500;
let inFlight: Promise<SyncResult> | null = null;

/** The read permissions Health Connect says are granted, and whether background reads are among them. */
export async function grantedHealth() {
  const all = await getGrantedPermissions();
  const types = new Set<ReadType>(READ_TYPES.filter((t) => all.some((p) => p.accessType === "read" && p.recordType === t)));
  const background = all.some((p) => p.recordType === "BackgroundAccessPermission");
  return { types: types as ReadonlySet<ReadType>, background };
}

async function run(reason: SyncReason): Promise<SyncResult> {
  const before = getHealthState();
  const now = new Date();
  if (!before.connected || !shouldSyncHealth(before.lastSync, now, reason)) return "skipped";
  try {
    const session = (await supabase.auth.getSession()).data.session;
    if (!session) return "skipped";
    setHealthState({ syncing: true });
    await initialize();
    const granted = await grantedHealth();
    if (!granted.types.size) {
      // Every permission was taken away in Health Connect: treat it as a disconnect, quietly.
      setHealthState({ connected: false, background: false });
      await scheduleHealthTask(false);
      return "skipped";
    }
    const { from, to } = healthReadWindow(before.lastSync, now);
    const read = await readHealth(granted.types, from, to);
    if (!read.readable) return "failed";
    const rows = dailyMetrics(read.records).map((m) => ({ owner: session.user.id, ...m }));
    for (let i = 0; i < rows.length; i += CHUNK) {
      const { error } = await supabase.from("metric_sample").upsert(rows.slice(i, i + CHUNK), { onConflict: "owner,kind,source,device,day" });
      if (error) return "failed";
    }
    setHealthState({ lastSync: now.toISOString(), background: granted.background, sources: read.sources.length ? read.sources : before.sources });
    return "synced";
  } catch {
    return "failed";
  } finally {
    setHealthState({ syncing: false });
  }
}

/**
 * Reads Health Connect and upserts the daily rows. One read at a time; opening the app is throttled to
 * once an hour. On any failure the last-sync time stays, so the next open tries again. Never throws.
 */
export function syncHealth(reason: SyncReason): Promise<SyncResult> {
  inFlight ??= run(reason).finally(() => {
    inFlight = null;
  });
  return inFlight;
}
