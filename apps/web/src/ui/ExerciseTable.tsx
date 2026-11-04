import { addSet, exerciseById, removeSet, updateSet, type PlanExercise } from "@barpath/core";
import { NumCell } from "./NumCell";

interface ExerciseTableProps {
  exercise: PlanExercise;
  first: boolean;
  last: boolean;
  onChange: (e: PlanExercise) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}

/** One exercise in a session: a row per set with reps, optional weight and RIR. */
export function ExerciseTable({ exercise, first, last, onChange, onMove, onRemove }: ExerciseTableProps) {
  const name = exerciseById(exercise.exerciseId)?.name ?? exercise.exerciseId;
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
          <span role="columnheader">Reps</span>
          <span role="columnheader">kg</span>
          <span role="columnheader">RIR</span>
          <span />
        </div>
        {exercise.sets.map((set, i) => (
          <div className="plan-set" role="row" key={i}>
            <span className="plan-set-n">{i + 1}</span>
            <NumCell label={`Set ${i + 1} reps`} value={set.reps} integer min={1} max={100} onChange={(reps) => reps && onChange(updateSet(exercise, i, { reps }))} />
            <NumCell label={`Set ${i + 1} weight`} value={set.weight} optional max={1000} placeholder="last" onChange={(weight) => onChange(updateSet(exercise, i, { weight }))} />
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
