import { addSet, exerciseById, removeSet, SET_KINDS, setLabels, updateSet, type PlanExercise, type SetKind } from "@barpath/core";
import { NumCell } from "./NumCell";

interface ExerciseTableProps {
  exercise: PlanExercise;
  /** "100 × 5" for each set last time this exercise was done. */
  previous: string[];
  first: boolean;
  last: boolean;
  onChange: (e: PlanExercise) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}

/** One exercise in a session: set type, last time, kg, reps and RIR for each set. */
export function ExerciseTable({ exercise, previous, first, last, onChange, onMove, onRemove }: ExerciseTableProps) {
  const name = exerciseById(exercise.exerciseId)?.name ?? exercise.exerciseId;
  const labels = setLabels(exercise.sets);
  return (
    <div className="plan-ex">
      <div className="plan-ex-head">
        <strong>{name}</strong>
        <button type="button" className="icon-btn" aria-label={`Move ${name} up`} disabled={first} onClick={() => onMove(-1)}>
          ↑
        </button>
        <button type="button" className="icon-btn" aria-label={`Move ${name} down`} disabled={last} onClick={() => onMove(1)}>
          ↓
        </button>
        <button type="button" className="icon-btn" aria-label={`Remove ${name}`} onClick={onRemove}>
          ✕
        </button>
      </div>
      <div className="plan-sets" role="table" aria-label={`${name} sets`}>
        <div className="plan-set head" role="row">
          <span role="columnheader">Set</span>
          <span role="columnheader">Prev</span>
          <span role="columnheader">kg</span>
          <span role="columnheader">Reps</span>
          <span role="columnheader">RIR</span>
          <span />
        </div>
        {exercise.sets.map((set, i) => (
          <div className="plan-set" role="row" key={i}>
            {/* The select shows the set's label; its options name each set type. */}
            <label className={`set-kind kind-${set.kind ?? "normal"}`}>
              <span aria-hidden>{labels[i]}</span>
              <select
                aria-label={`Set ${i + 1} type`}
                value={set.kind ?? "normal"}
                onChange={(e) => onChange(updateSet(exercise, i, { kind: e.target.value as SetKind }))}
              >
                {SET_KINDS.map((k) => (
                  <option key={k.kind} value={k.kind}>
                    {k.name}
                  </option>
                ))}
              </select>
            </label>
            <span className="plan-prev">{previous[i] ?? "–"}</span>
            <NumCell label={`Set ${i + 1} weight`} value={set.weight} optional max={1000} placeholder="last" onChange={(weight) => onChange(updateSet(exercise, i, { weight }))} />
            <NumCell label={`Set ${i + 1} reps`} value={set.reps} integer min={1} max={100} onChange={(reps) => reps && onChange(updateSet(exercise, i, { reps }))} />
            <NumCell label={`Set ${i + 1} RIR`} value={set.rir} optional max={10} onChange={(rir) => onChange(updateSet(exercise, i, { rir }))} />
            <button type="button" className="icon-btn" aria-label={`Remove set ${i + 1}`} disabled={exercise.sets.length === 1} onClick={() => onChange(removeSet(exercise, i))}>
              ✕
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="plan-add" aria-label={`Add a set to ${name}`} onClick={() => onChange(addSet(exercise))}>
        Set
      </button>
    </div>
  );
}
