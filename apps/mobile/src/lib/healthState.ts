import type { HealthOrigin, HealthType } from "@barpath/core";
import { useSyncExternalStore } from "react";
import { readPref, writePref } from "./db";

// What the phone remembers about the Health Connect link, in the local pref table so the
// background task can read it without the UI.

export type TypeSync = Partial<Record<HealthType, string>>;

export interface HealthState {
  connected: boolean;
  /** The account that connected; reads for any other signed-in account are skipped. */
  owner: string | null;
  /** Background reads were granted, so the daily task is scheduled. */
  background: boolean;
  /** ISO time of the last run that read and uploaded every type. */
  lastSync: string | null;
  /** ISO time of the last run that started; opening the app throttles on this. */
  lastAttempt: string | null;
  /** The latest run did not finish every type. */
  lastFailed: boolean;
  /** Per record type, when its last read reached the server; its next window starts from here. */
  typeSync: TypeSync;
  /** Source apps and devices found in the last read. */
  sources: HealthOrigin[];
  syncing: boolean;
}

const KEYS = {
  connected: "health.connected",
  owner: "health.owner",
  background: "health.background",
  lastSync: "health.lastSync",
  lastAttempt: "health.lastAttempt",
  lastFailed: "health.lastFailed",
  typeSync: "health.typeSync",
  sources: "health.sources",
} as const;

function json<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(readPref(key) ?? "") as T;
  } catch {
    return fallback;
  }
}

function load(): HealthState {
  const owner = readPref(KEYS.owner) || null;
  return {
    // A link from an older build has no owner: it has to be made again.
    connected: readPref(KEYS.connected) === "1" && !!owner,
    owner,
    background: readPref(KEYS.background) === "1",
    lastSync: readPref(KEYS.lastSync) || null,
    lastAttempt: readPref(KEYS.lastAttempt) || null,
    lastFailed: readPref(KEYS.lastFailed) === "1",
    typeSync: json<TypeSync>(KEYS.typeSync, {}),
    sources: json<HealthOrigin[]>(KEYS.sources, []),
    syncing: false,
  };
}

let state = load();
let generation = 0;
const listeners = new Set<() => void>();

export const getHealthState = () => state;

/** Bumped when the link is made, reset or dropped; a run started under an older one must not write anything back. */
export const getGeneration = () => generation;
export const bumpGeneration = () => ++generation;

/** Merges a change, saves what is persisted and tells the screens. */
export function setHealthState(patch: Partial<HealthState>) {
  state = { ...state, ...patch };
  if ("connected" in patch) writePref(KEYS.connected, state.connected ? "1" : "0");
  if ("owner" in patch) writePref(KEYS.owner, state.owner ?? "");
  if ("background" in patch) writePref(KEYS.background, state.background ? "1" : "0");
  if ("lastSync" in patch) writePref(KEYS.lastSync, state.lastSync ?? "");
  if ("lastAttempt" in patch) writePref(KEYS.lastAttempt, state.lastAttempt ?? "");
  if ("lastFailed" in patch) writePref(KEYS.lastFailed, state.lastFailed ? "1" : "0");
  if ("typeSync" in patch) writePref(KEYS.typeSync, JSON.stringify(state.typeSync));
  if ("sources" in patch) writePref(KEYS.sources, JSON.stringify(state.sources));
  listeners.forEach((l) => l());
}

/** Everything about the link, as when never connected. */
export const UNLINKED: Partial<HealthState> = { connected: false, owner: null, background: false, lastSync: null, lastAttempt: null, lastFailed: false, typeSync: {}, sources: [], syncing: false };

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export function useHealthState(): HealthState {
  return useSyncExternalStore(subscribe, getHealthState);
}
