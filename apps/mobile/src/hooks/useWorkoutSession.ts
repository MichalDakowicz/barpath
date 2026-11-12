import { addExercise, addSet as addPlanSet, kg, removeExercise, removeSet as removePlanSet, restFor, rirToRpe, roundToPlates, stepLoad, targetOf, updateExercise, warmupSets, withWarmups, type EffortScale, type PlateStock, type SetDraft, type SetKind, type Workout } from "@barpath/core";
import { useState } from "react";
import type { KeypadKey } from "../ui/Keypad";
import { startRestTimer, stopRestTimer } from "../lib/restTimer";
import { addSet, getSets, removeSet, updateSet } from "../lib/sets";
import { finishWorkout, saveWorkout } from "../lib/workouts";
import { fromShown, rowKey, toShown, useWorkoutRows, type Block, type Field, type Overrides } from "./useWorkoutRows";

interface Focus {
  block: number;
  row: number;
  field: Field;
}

const STEP: Record<Field, number> = { weight: 2.5, reps: 1, effort: 0.5 };
const ORDER: Field[] = ["weight", "reps", "effort"];

function limits(field: Field, scale: EffortScale): [number, number] {
  if (field === "weight") return [0, 1000];
  if (field === "reps") return [0, 100];
  return scale === "rir" ? [0, 9] : [1, 10];
}

export type WorkoutSession = ReturnType<typeof useWorkoutSession>;

/** A workout in progress: its rows, the keypad's target field and every action on the screen. */
export function useWorkoutSession(workout: Workout, bar: number, scale: EffortScale, plates: PlateStock[]) {
  const [overrides, setOverrides] = useState<Overrides>({});
  const [focus, setFocus] = useState<Focus | null>(null);
  // The set just logged, for the PR toast; undoing it drops the toast with it.
  const [fresh, setFresh] = useState<string | null>(null);
  // Digits typed since the field got focus; null until the first key, which replaces the value.
  const [buffer, setBuffer] = useState<string | null>(null);
  const blocks = useWorkoutRows(workout, bar, overrides, plates, scale);
  // Sets actually done; skipped rows are logged but don't count.
  const setCount = blocks.reduce((n, b) => n + b.rows.filter((r) => r.set && !r.set.skipped).length, 0);
  const plannedCount = blocks.reduce((n, b) => n + b.rows.length, 0);

  /** Shown value of a field, in the user's effort scale. */
  function shown(b: Block, row: number, field: Field): number | undefined {
    const d = b.rows[row]!.draft;
    if (field === "effort") return d.rir === undefined ? undefined : toShown(d.rir, scale);
    return d[field];
  }

  function write(f: Focus, value: number | undefined) {
    const b = blocks[f.block]!;
    const row = b.rows[f.row]!;
    const patch: Partial<SetDraft> =
      f.field === "effort" ? { rir: value === undefined ? undefined : fromShown(value, scale) } : { [f.field]: value ?? 0 };
    if (row.set) {
      const next = { ...row.draft, ...patch };
      updateSet({ ...row.set, weight: next.weight, reps: Math.max(1, next.reps), rpe: next.rir === undefined ? undefined : rirToRpe(next.rir) });
    } else {
      setOverrides((o) => ({ ...o, [rowKey(f.block, f.row)]: { ...o[rowKey(f.block, f.row)], ...patch } }));
    }
  }

  function key(k: KeypadKey) {
    if (!focus) return;
    const text = k === "del" ? (buffer ?? "").slice(0, -1) : (buffer ?? "") + k;
    const [min, max] = limits(focus.field, scale);
    const v = Number(text);
    if (text === "" || text === ".") {
      setBuffer(text);
      if (focus.field === "effort") write(focus, undefined);
      return;
    }
    if (!Number.isFinite(v) || v > max) return;
    setBuffer(text);
    if (v >= min) write(focus, v);
  }

  function stepAt(f: Focus, dir: -1 | 1) {
    const [min, max] = limits(f.field, scale);
    const cur = shown(blocks[f.block]!, f.row, f.field) ?? (f.field === "effort" ? (scale === "rir" ? 2 : 8) : 0);
    setBuffer(null);
    // Barbell weights step to the next load the plates can make.
    if (f.field === "weight" && blocks[f.block]!.barbell) return write(f, stepLoad(cur, dir, bar, plates));
    write(f, Math.min(max, Math.max(min, Math.round((cur + dir * STEP[f.field]) * 100) / 100)));
  }

  function next() {
    if (!focus) return;
    const i = ORDER.indexOf(focus.field);
    setBuffer(null);
    if (i < ORDER.length - 1) return setFocus({ ...focus, field: ORDER[i + 1]! });
    const rows = blocks[focus.block]!.rows;
    setFocus(focus.row + 1 < rows.length ? { block: focus.block, row: focus.row + 1, field: "weight" } : null);
  }

  /** Save the block's next row: done, or skipped with the planned numbers. */
  function save(b: Block, row: number, skipped: boolean, at = new Date().toISOString()) {
    const r = b.rows[row];
    if (!r || r.set || r.draft.reps < 1) return null;
    const { weight, reps, rir, kind } = r.draft;
    const target = targetOf(workout.exercises[b.index]!.sets[row]);
    return addSet({
      exerciseId: b.exerciseId,
      weight,
      reps,
      at,
      workoutId: workout.id,
      ...(rir === undefined || skipped ? {} : { rpe: rirToRpe(rir) }),
      ...(kind && kind !== "normal" ? { kind } : {}),
      ...(target ? { target } : {}),
      ...(skipped ? { skipped: true } : {}),
    });
  }

  function log(b: Block) {
    const stored = save(b, b.done, false);
    if (!stored) return;
    setFresh(stored.id);
    void startRestTimer(b.exerciseId, restFor(workout.exercises[b.index]!));
    setFocus(null);
    setBuffer(null);
  }

  const freshBlock = fresh ? blocks.find((b) => b.rows.some((r) => r.set?.id === fresh)) : undefined;
  const freshRow = freshBlock?.rows.find((r) => r.set?.id === fresh);

  return {
    blocks,
    setCount,
    plannedCount,
    focus,
    /** Records the set just logged beat; null when it beat none. */
    newPrs: freshBlock && freshRow?.prs.length ? { id: fresh!, name: freshBlock.name, set: freshRow.set!, prs: freshRow.prs } : null,
    dismissPrs: () => setFresh(null),
    /** What the focused cell shows: the digits being typed, else the value. */
    display: (b: Block, row: number, field: Field) => {
      const typing = focus?.block === b.index && focus.row === row && focus.field === field && buffer !== null;
      const v = shown(b, row, field);
      return typing ? buffer! : v === undefined ? "–" : kg(v);
    },
    focusField: (block: number, row: number, field: Field) => {
      setFocus({ block, row, field });
      setBuffer(null);
      setFresh(null);
    },
    hide: () => setFocus(null),
    key,
    step: (dir: -1 | 1) => focus && stepAt(focus, dir),
    /** ± on a field without the keypad, for gym mode. */
    nudge: (b: Block, row: number, field: Field, dir: -1 | 1) => stepAt({ block: b.index, row, field }, dir),
    next,
    log,
    undo: (b: Block) => {
      const last = b.rows[b.done - 1]?.set;
      if (!last) return;
      removeSet(last.id);
      stopRestTimer();
    },
    /** Put a suggested weight on every work row not logged yet, from the hint's row on. */
    applyHint: (b: Block) => {
      const hint = b.hint;
      if (!hint) return;
      setOverrides((o) => {
        const next = { ...o };
        for (const r of b.rows) {
          if (r.index < hint.fromRow || r.set || r.draft.kind === "warmup") continue;
          next[rowKey(b.index, r.index)] = { ...next[rowKey(b.index, r.index)], weight: hint.weight };
        }
        return next;
      });
    },
    addRow: (b: Block) => saveWorkout(updateExercise(workout, b.index, addPlanSet)),
    /** Change a set's type: the logged set itself, or the row still to log. */
    setKind: (b: Block, row: number, kind: SetKind) => {
      const set = b.rows[row]?.set;
      if (set) updateSet({ ...set, kind: kind === "normal" ? undefined : kind });
      else setOverrides((o) => ({ ...o, [rowKey(b.index, row)]: { ...o[rowKey(b.index, row)], kind } }));
    },
    /** Drop a planned row not logged yet. */
    removeRow: (b: Block, row: number) => {
      if (b.rows[row]?.set) return;
      setOverrides({});
      setFocus(null);
      saveWorkout(updateExercise(workout, b.index, (e) => removePlanSet(e, row)));
    },
    /** Warm-up sets from the empty bar up to the first work set, before anything is logged. */
    addWarmups: (b: Block) => {
      const work = b.rows.find((r) => r.draft.kind !== "warmup")?.draft.weight;
      if (b.done > 0 || work === undefined) return;
      const warmups = warmupSets(work, bar, plates);
      if (!warmups.length) return;
      // Rows shift down, and overrides are keyed by position: move this exercise's edits with them.
      setOverrides((o) =>
        Object.fromEntries(
          Object.entries(o).map(([k, v]) => {
            const [block, row] = k.split(":").map(Number) as [number, number];
            return [block === b.index ? rowKey(block, row + warmups.length) : k, v];
          }),
        ),
      );
      setFocus(null);
      saveWorkout(updateExercise(workout, b.index, (e) => withWarmups(e, warmups)));
    },
    /** What the keypad's ± does to the focused field: "2.5", or the next plate jump. */
    stepLabel: () => {
      if (!focus) return "";
      const b = blocks[focus.block]!;
      if (focus.field !== "weight" || !b.barbell) return String(STEP[focus.field]);
      // Measured from a loadable weight, so 101 kg still reads as the 2.5 kg plate jump.
      const base = roundToPlates(shown(b, focus.row, "weight") ?? bar, bar, plates);
      return kg(Math.max(0.25, stepLoad(base, 1, bar, plates) - base));
    },
    addExercise: (exerciseId: string) => saveWorkout(addExercise(workout, exerciseId)),
    removeExercise: (b: Block) => {
      if (b.done > 0) return;
      // Overrides are keyed by position, which shifts once an exercise is gone.
      setOverrides({});
      setFocus(null);
      saveWorkout(removeExercise(workout, b.index));
    },
    /** Mark the next planned row as skipped and move on. */
    skip: (b: Block) => {
      save(b, b.done, true);
      setFocus(null);
      setBuffer(null);
    },
    /**
     * Planned rows left unlogged are saved as skipped, so the plan's adherence is on record.
     * A workout with nothing done is dropped, and its skipped sets with it: they would point at
     * a workout the server no longer has.
     */
    finish: () => {
      stopRestTimer();
      const mine = getSets().filter((s) => s.workoutId === workout.id);
      if (!mine.some((s) => !s.skipped)) {
        for (const s of mine) removeSet(s.id);
        return finishWorkout(workout, 0);
      }
      const now = Date.now();
      let n = 0;
      for (const b of blocks) for (let row = b.done; row < b.rows.length; row++) save(b, row, true, new Date(now + n++).toISOString());
      finishWorkout(workout, setCount);
    },
  };
}
