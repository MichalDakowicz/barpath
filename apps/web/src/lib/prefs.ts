import { useSyncExternalStore } from "react";
import { PREF_COLUMNS, prefFromRow, prefToRow, type ExercisePref, type ExercisePrefRow, type PrefKind } from "@barpath/core";
import { supabase } from "./supabase";

// Like / dislike / avoid per exercise. Signed in: saved to Supabase on each change; local mode:
// kept in localStorage.

const LOCAL_KEY = "barpath.prefs.local";
let userId: string | null = null;
let prefs: ExercisePref[] = readLocal();
const listeners = new Set<() => void>();

function readLocal(): ExercisePref[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]") as ExercisePref[];
  } catch {
    return [];
  }
}

function set(next: ExercisePref[]) {
  prefs = next;
  if (!userId) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    } catch {
      // storage blocked: keep them for this tab
    }
  }
  listeners.forEach((l) => l());
}

export async function attachPrefs(id: string) {
  userId = id;
  set([]);
  if (!supabase) return;
  const { data, error } = await supabase.from("exercise_pref").select(PREF_COLUMNS);
  if (userId === id && !error) set((data as ExercisePrefRow[]).map(prefFromRow));
}

export function detachPrefs() {
  userId = null;
  set(readLocal());
}

export async function setPref(exerciseId: string, pref: PrefKind) {
  const p = { id: exerciseId, pref, updatedAt: new Date().toISOString() };
  set([...prefs.filter((x) => x.id !== exerciseId), p]);
  // Supabase queries only run once awaited.
  if (userId && supabase) await supabase.from("exercise_pref").upsert(prefToRow(p));
}

export async function clearPref(exerciseId: string) {
  set(prefs.filter((x) => x.id !== exerciseId));
  if (userId && supabase) await supabase.from("exercise_pref").delete().eq("id", exerciseId);
}

export const getPrefs = () => prefs;

export const usePrefs = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => prefs,
  );
