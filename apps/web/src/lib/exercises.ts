import { useSyncExternalStore } from "react";
import { EXERCISE_COLUMNS, exerciseFromRow, setLibrary, type Exercise, type ExerciseRow } from "@barpath/core";
import { supabase } from "./supabase";

// The exercise library: cached in the browser so names resolve instantly, refreshed from
// Supabase after sign-in. Registered in core, so exerciseById() covers it everywhere.

const KEY = "barpath.exercises.v1";
const listeners = new Set<() => void>();
let version = 0;

function apply(list: Exercise[]) {
  setLibrary(list);
  version++;
  listeners.forEach((l) => l());
}

try {
  const cached = localStorage.getItem(KEY);
  if (cached) apply(JSON.parse(cached) as Exercise[]);
} catch {
  // no cache: the starter lifts still work until the fetch lands
}

export async function loadLibrary() {
  if (!supabase) return;
  const rows: ExerciseRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("exercise").select(EXERCISE_COLUMNS).order("name").range(from, from + 999);
    if (error) return;
    rows.push(...(data as ExerciseRow[]));
    if (data.length < 1000) break;
  }
  const list = rows.map(exerciseFromRow);
  apply(list);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // storage full: the in-memory library still works for this tab
  }
}

/** Re-renders when the library changes. */
export const useLibraryVersion = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
