import { BASELINE_COLUMNS, localDay, METRIC_COLUMNS, READINESS_METRICS, type Baseline, type ReadinessSample } from "@barpath/core";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { readPref, writePref } from "./db";
import { supabase } from "./supabase";
import { RETRY_MS } from "./sync";

interface Snapshot {
  baselines: Baseline[];
  samples: ReadinessSample[];
}

const EMPTY: Snapshot = { baselines: [], samples: [] };
const cacheKey = (user: string) => `readiness:${user}`;
let owner: string | null = null;
let snapshot = EMPTY;
let timer: ReturnType<typeof setTimeout> | undefined;
let generation = 0;
const requests = new Map<string, symbol>();
const listeners = new Set<() => void>();

function load(user: string): Snapshot {
  const cached = readPref(cacheKey(user));
  return cached ? JSON.parse(cached) as Snapshot : EMPTY;
}

function publish(data: Snapshot) {
  snapshot = data;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useReadinessData = () => useSyncExternalStore(subscribe, () => snapshot);

async function pull(user: string, live: () => boolean): Promise<boolean> {
  const request = Symbol();
  requests.set(user, request);
  try {
    const [baselines, samples] = await Promise.all([
      supabase.from("baseline").select(BASELINE_COLUMNS).eq("owner", user),
      supabase.from("metric_sample").select(`${METRIC_COLUMNS}, updated_at`)
        .eq("owner", user).eq("day", localDay(new Date())).in("kind", READINESS_METRICS),
    ]);
    if (baselines.error && samples.error) return false;
    if (!live() || requests.get(user) !== request) return true;
    const previous = baselines.error || samples.error ? load(user) : EMPTY;
    const data: Snapshot = {
      baselines: baselines.error ? previous.baselines : baselines.data as Baseline[],
      samples: samples.error ? previous.samples : samples.data as ReadinessSample[],
    };
    writePref(cacheKey(user), JSON.stringify(data));
    if (owner === user) publish(data);
    return !baselines.error && !samples.error;
  } catch {
    return false;
  } finally {
    if (requests.get(user) === request) requests.delete(user);
  }
}

function schedule(delay: number) {
  clearTimeout(timer);
  const user = owner;
  if (!user || AppState.currentState === "background" || AppState.currentState === "inactive") return;
  const attached = generation;
  const live = () => generation === attached;
  timer = setTimeout(async () => {
    if (live() && !(await pull(user, live)) && live()) schedule(RETRY_MS);
  }, delay);
}

AppState.addEventListener("change", (state) => {
  if (state === "active") schedule(0);
  else clearTimeout(timer);
});

export function attachReadiness(user: string) {
  if (owner === user) return;
  generation++;
  owner = user;
  publish(load(user));
  schedule(0);
}

export function detachReadiness() {
  generation++;
  if (owner) requests.delete(owner);
  owner = null;
  clearTimeout(timer);
  publish(EMPTY);
}

/** Health writes precede refresh. Pull today's readings even when we already refreshed today. */
export async function syncReadinessAfterHealth(user: string, now: Date, live: () => boolean) {
  const day = localDay(now);
  const key = `readiness-refresh:${user}`;
  if (live() && readPref(key) !== day) {
    // Keep repeated Health Connect reads from recomputing the same window on the server.
    writePref(key, day);
    try {
      await supabase.rpc("refresh_my_baseline");
    } catch {
      // The nightly job will refresh a baseline if the phone can't.
    }
  }
  if (live() && !(await pull(user, live)) && owner === user) schedule(RETRY_MS);
}
