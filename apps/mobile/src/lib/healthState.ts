import type { HealthOrigin } from "@barpath/core";
import { useSyncExternalStore } from "react";
import { readPref, writePref } from "./db";

// What the phone remembers about the Health Connect link, in the local pref table so the
// background task can read it without the UI.

export interface HealthState {
  connected: boolean;
  /** Background reads were granted, so the daily task is scheduled. */
  background: boolean;
  /** ISO time of the last read that reached the server. */
  lastSync: string | null;
  /** Source apps and devices found in the last read. */
  sources: HealthOrigin[];
  syncing: boolean;
}

const CONNECTED = "health.connected";
const BACKGROUND = "health.background";
const LAST_SYNC = "health.lastSync";
const SOURCES = "health.sources";

function load(): HealthState {
  let sources: HealthOrigin[] = [];
  try {
    sources = JSON.parse(readPref(SOURCES) ?? "[]") as HealthOrigin[];
  } catch {
    // unreadable list: the next read rebuilds it
  }
  return { connected: readPref(CONNECTED) === "1", background: readPref(BACKGROUND) === "1", lastSync: readPref(LAST_SYNC) || null, sources, syncing: false };
}

let state = load();
const listeners = new Set<() => void>();

export const getHealthState = () => state;

/** Merges a change, saves what is persisted and tells the screens. */
export function setHealthState(patch: Partial<HealthState>) {
  state = { ...state, ...patch };
  if ("connected" in patch) writePref(CONNECTED, state.connected ? "1" : "0");
  if ("background" in patch) writePref(BACKGROUND, state.background ? "1" : "0");
  if ("lastSync" in patch) writePref(LAST_SYNC, state.lastSync ?? "");
  if ("sources" in patch) writePref(SOURCES, JSON.stringify(state.sources));
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export function useHealthState(): HealthState {
  return useSyncExternalStore(subscribe, getHealthState);
}
