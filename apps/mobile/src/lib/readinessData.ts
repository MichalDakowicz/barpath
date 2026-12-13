import { BASELINE_COLUMNS, localDay, METRIC_COLUMNS, READINESS_METRICS, type Baseline, type ReadinessSample } from "@barpath/core";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { readPref, writePref } from "./db";
import { supabase } from "./supabase";
import { RETRY_MS } from "./sync";

interface Snapshot {
  baselines: Baseline[];
  samples: ReadinessSample[];
  day?: string;
  pulledAt?: number;
}

const PULL_MAX_AGE_MS = 60 * 60 * 1000;
const MAX_RETRIES = 3;
const MAX_RETRY_DELAY_MS = 60_000;
const EMPTY: Snapshot = { baselines: [], samples: [] };
const cacheKey = (user: string) => `readiness:${user}`;
let owner: string | null = null;
let snapshot = EMPTY;
let timer: ReturnType<typeof setTimeout> | undefined;
let generation = 0;
let retries = 0;
const requests = new Map<string, symbol>();
const listeners = new Set<() => void>();

function load(user: string): Snapshot {
  const cached = readPref(cacheKey(user));
  if (!cached) return EMPTY;
  try {
    const data = JSON.parse(cached) as Snapshot | null;
    return Array.isArray(data?.baselines) && Array.isArray(data.samples) ? data : EMPTY;
  } catch {
    return EMPTY;
  }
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
  const current = () => live() && requests.get(user) === request;
  const day = localDay(new Date());
  try {
    const [baselines, samples] = await Promise.all([
      supabase.from("baseline").select(BASELINE_COLUMNS).eq("owner", user),
      supabase.from("metric_sample").select(`${METRIC_COLUMNS}, updated_at`)
        .eq("owner", user).eq("day", day).in("kind", READINESS_METRICS),
    ]);
    if (!current()) return true;
    if (baselines.error && samples.error) return false;
    const complete = !baselines.error && !samples.error;
    const previous = complete ? EMPTY : load(user);
    const cachedDay = samples.error ? previous.day : day;
    const data: Snapshot = {
      baselines: baselines.error ? previous.baselines : baselines.data as Baseline[],
      samples: samples.error ? previous.samples : samples.data as ReadinessSample[],
      day: cachedDay,
      pulledAt: complete ? Date.now() : cachedDay === previous.day ? previous.pulledAt : undefined,
    };
    writePref(cacheKey(user), JSON.stringify(data));
    if (owner === user) {
      if (complete) cancelPull();
      publish(data);
    }
    return complete;
  } catch {
    return !current();
  } finally {
    if (requests.get(user) === request) requests.delete(user);
  }
}

function cancelPull() {
  clearTimeout(timer);
  timer = undefined;
}

function isFresh(now: Date) {
  if (snapshot.day !== localDay(now) || typeof snapshot.pulledAt !== "number") return false;
  const age = now.getTime() - snapshot.pulledAt;
  return age >= 0 && age < PULL_MAX_AGE_MS;
}

function schedule(retry = false) {
  const user = owner;
  if (!user || timer !== undefined || AppState.currentState === "background" || AppState.currentState === "inactive") return;
  if (retry ? retries >= MAX_RETRIES : isFresh(new Date())) return;
  const attached = generation;
  const live = () => generation === attached;
  const delay = retry ? Math.min(RETRY_MS * 2 ** retries, MAX_RETRY_DELAY_MS) : 0;
  timer = setTimeout(async () => {
    timer = undefined;
    if (!live() || requests.has(user)) return;
    if (retry) retries++;
    if (!(await pull(user, live)) && live()) schedule(true);
  }, delay);
}

function resumePulls() {
  cancelPull();
  retries = 0;
  schedule();
}

AppState.addEventListener("change", (state) => {
  if (state === "active") resumePulls();
  else cancelPull();
});

export function attachReadiness(user: string) {
  if (owner === user) return;
  generation++;
  owner = user;
  publish(load(user));
  resumePulls();
}

export function detachReadiness() {
  generation++;
  if (owner) requests.delete(owner);
  owner = null;
  cancelPull();
  publish(EMPTY);
}

/** Health writes precede refresh. Pull today's readings even when we already refreshed today. */
export async function syncReadinessAfterHealth(user: string, now: Date, live: () => boolean) {
  const day = localDay(now);
  const key = `readiness-refresh:${user}`;
  if (live() && readPref(key) !== day) {
    // Keep repeated Health Connect reads from recomputing the same window on the server.
    try {
      const { error } = await supabase.rpc("refresh_my_baseline");
      if (!error && live()) writePref(key, day);
    } catch {
      // The nightly job will refresh a baseline if the phone can't.
    }
  }
  if (live() && !(await pull(user, live)) && live() && owner === user) schedule(true);
}
