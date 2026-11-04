import { addExercise, EXERCISES, move, removeExercise, updateExercise, type PlanSession } from "@barpath/core";
import { ExerciseTable } from "./ExerciseTable";

interface SessionCardProps {
  session: PlanSession;
  index: number;
  count: number;
  onChange: (s: PlanSession) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}

/** One plan session with its exercises; on desktop the sessions sit side by side. */
export function SessionCard({ session, index, count, onChange, onMove, onRemove }: SessionCardProps) {
  return (
    <article className="plan-session">
      <div className="plan-session-head">
        <span className="plan-pos">{index + 1}</span>
        <input
          className="plan-session-name"
          aria-label="Session name"
          defaultValue={session.name}
          maxLength={40}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (name && name !== session.name) onChange({ ...session, name });
            else e.target.value = session.name;
          }}
        />
        <button type="button" className="icon-btn" aria-label="Move session earlier" disabled={index === 0} onClick={() => onMove(-1)}>
          ←
        </button>
        <button type="button" className="icon-btn" aria-label="Move session later" disabled={index === count - 1} onClick={() => onMove(1)}>
          →
        </button>
        <button type="button" className="icon-btn" aria-label="Remove session" disabled={count === 1} onClick={onRemove}>
          ✕
        </button>
      </div>

      {session.exercises.map((e, i) => (
        <ExerciseTable
          key={`${e.exerciseId}-${i}`}
          exercise={e}
          first={i === 0}
          last={i === session.exercises.length - 1}
          onChange={(next) => onChange(updateExercise(session, i, () => next))}
          onMove={(by) => onChange({ ...session, exercises: move(session.exercises, i, by) })}
          onRemove={() => onChange(removeExercise(session, i))}
        />
      ))}

      <select
        className="plan-add-ex"
        aria-label="Add exercise"
        value=""
        onChange={(e) => e.target.value && onChange(addExercise(session, e.target.value))}
      >
        <option value="">+ Exercise</option>
        {EXERCISES.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
    </article>
  );
}
