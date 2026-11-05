import { EXERCISE_COLUMNS, exerciseFromRow, setLibrary, type Exercise, type ExerciseRow } from "@barpath/core";
import { useSyncExternalStore } from "react";
import { readPref, writePref } from "./db";
import { supabase } from "./supabase";

// The exercise library: cached on the device so names resolve offline, refreshed from Supabase
// after sign-in. Registered in core, so exerciseById() covers it everywhere.

const KEY = "exerciseLibrary";
const listeners = new Set<() => void>();
let version = 0;

function apply(list: Exercise[]) {
  setLibrary(list);
  version++;
  listeners.forEach((l) => l());
}

const cached = readPref(KEY);
if (cached) apply(JSON.parse(cached) as Exercise[]);

export async function loadLibrary() {
  const rows: ExerciseRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("exercise").select(EXERCISE_COLUMNS).order("name").range(from, from + 999);
    if (error) return;
    rows.push(...(data as ExerciseRow[]));
    if (data.length < 1000) break;
  }
  const list = rows.map(exerciseFromRow);
  apply(list);
  writePref(KEY, JSON.stringify(list));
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
