import { PREF_COLUMNS, prefFromRow, prefToRow, type ExercisePref, type ExercisePrefRow, type PrefKind } from "@barpath/core";
import { createDocStore } from "./docs";

// Like / dislike / avoid per exercise, synced like setup notes.

const store = createDocStore<ExercisePref, ExercisePrefRow>({
  table: "exercise_pref",
  columns: PREF_COLUMNS,
  fromRow: prefFromRow,
  toRow: prefToRow,
});

export const attachPrefs = store.attach;
export const detachPrefs = store.detach;
export const usePrefs = store.use;
export const clearPref = store.remove;

export function setPref(exerciseId: string, pref: PrefKind) {
  store.save([{ id: exerciseId, pref, updatedAt: new Date().toISOString() }]);
}
