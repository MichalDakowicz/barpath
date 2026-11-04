import { lastSession, prefillSet, sessionSets } from "@barpath/core";
import { useState } from "react";
import { addSet, useSets } from "../lib/sets";

interface Draft {
  weight: number;
  reps: number;
  rpe?: number;
}

/**
 * The set screen for one exercise: today's sets, the last session and the next set to log.
 * The draft starts from the prefill; edits apply only to the set being entered.
 */
export function useWorkout(exerciseId: string, bar: number) {
  const sets = useSets();
  const today = new Date().toISOString().slice(0, 10);
  const done = sessionSets(sets, exerciseId, today);
  const last = lastSession(sets, exerciseId, today);
  const prefill = prefillSet(sets, exerciseId, today, bar);

  // Edits belong to one set slot; logging a set or switching lift moves to a new key.
  const key = `${exerciseId}:${done.length}`;
  const [edit, setEdit] = useState<{ key: string; draft: Draft } | null>(null);
  const draft: Draft = edit?.key === key ? edit.draft : { weight: prefill.weight, reps: prefill.reps };

  const change = (patch: Partial<Draft>) => setEdit({ key, draft: { ...draft, ...patch } });
  const log = () => addSet({ exerciseId, ...draft, at: new Date().toISOString() });

  return { key, done, last, source: prefill.source, draft, change, log };
}
