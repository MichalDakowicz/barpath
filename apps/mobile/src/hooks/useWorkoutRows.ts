import { exerciseById, kg, liveHint, prefillRow, previousSets, prsOf, setLabels, startHint, type EffortScale, type LoadHint, type PlateStock, type PrHit, type SetDraft, type StoredSet, type Workout } from "@barpath/core";
import { useSets } from "../lib/sets";

export type Field = "weight" | "reps" | "effort";

export interface Row {
  index: number;
  /** "100 × 5" from the same set last time. */
  prev: string | null;
  draft: SetDraft;
  /** The logged set once the row is done. */
  set?: StoredSet;
  /** Records the logged set beat when it was saved. */
  prs: PrHit[];
}

export interface Block {
  index: number;
  exerciseId: string;
  name: string;
  rows: Row[];
  /** The set column per row: 1, 2, 3… or W / F / D / C. */
  labels: string[];
  /** Loaded on a barbell: rows get plate math. */
  barbell: boolean;
  /** Sets logged so far; only the next row can be logged and only the last one undone. */
  done: number;
  /** A suggested weight for the rows from `fromRow` on, to accept with a tap. */
  hint: (LoadHint & { fromRow: number }) | null;
}

export type Overrides = Record<string, Partial<SetDraft>>;
export const rowKey = (block: number, row: number) => `${block}:${row}`;

/** Effort is kept as RIR in drafts; shown in the user's scale. */
export const toShown = (rir: number, scale: EffortScale) => (scale === "rir" ? rir : 10 - rir);
export const fromShown = (v: number, scale: EffortScale) => (scale === "rir" ? v : 10 - v);

/** Set rows for every exercise in the workout: logged sets first, then prefilled ones. */
export function useWorkoutRows(workout: Workout, bar: number, overrides: Overrides, plates: PlateStock[], scale: EffortScale): Block[] {
  const sets = useSets();
  return workout.exercises.map((e, bi) => {
    const logged = sets.filter((s) => s.workoutId === workout.id && s.exerciseId === e.exerciseId);
    const previous = previousSets(sets, e.exerciseId, workout.id);
    const count = Math.max(e.sets.length, logged.length);
    const rows: Row[] = [];
    for (let i = 0; i < count; i++) {
      const p = previous[i];
      const set = logged[i];
      const base = prefillRow(e.sets, logged.slice(0, i), previous, i, bar);
      rows.push({
        index: i,
        prev: p ? (p.skipped ? "skipped" : `${kg(p.weight)} × ${p.reps}`) : null,
        draft: set
          ? { weight: set.weight, reps: set.reps, rir: set.rpe === undefined ? undefined : 10 - set.rpe, kind: set.kind }
          : { ...base, ...overrides[rowKey(bi, i)] },
        set,
        prs: set ? prsOf(sets, set) : [],
      });
    }
    const labels = setLabels(rows.map((x) => x.draft));
    const ex = exerciseById(e.exerciseId);
    const barbell = ex?.barbell ?? false;
    const ctx = { scale, ...(barbell && { bar, plates }) };
    let hint: Block["hint"] = null;
    const next = rows[logged.length];
    if (next && !next.set && next.draft.kind !== "warmup") {
      const last = logged.at(-1);
      // Before the first work set: from the last session, unless the plan fixed the weight.
      const found = last ? (last.skipped ? null : liveHint(last, e.sets[logged.length - 1]?.rir, next.draft.weight, ctx)) : e.sets[next.index]?.weight === undefined ? startHint(previous, next.draft.weight, ctx) : null;
      if (found) hint = { ...found, fromRow: next.index };
    }
    return { index: bi, exerciseId: e.exerciseId, name: ex?.name ?? e.exerciseId, barbell, rows, labels, done: logged.length, hint };
  });
}
