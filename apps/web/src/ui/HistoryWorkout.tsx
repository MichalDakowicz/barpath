import { dayLabel, exerciseById, kg, splitSkipped, timeLabel, workoutSummaryText, type EffortScale, type HistoryEntry } from "@barpath/core";
import { useState } from "react";
import type { StoredSet } from "../lib/store";
import { HistorySet } from "./HistorySet";

type WorkoutItem = Extract<HistoryEntry, { kind: "workout" }>;

interface Props {
  entry: WorkoutItem;
  prsBySet: Map<string, string[]>;
  scale: EffortScale;
  onEdit: (s: StoredSet) => void;
  onDelete: (s: StoredSet) => void;
  onDeleteWorkout: () => void;
}

const nameOf = (id: string) => exerciseById(id)?.name ?? id;

/** One workout: summary and a line per logged exercise; "Show sets" opens the per-set rows by exercise. */
export function HistoryWorkout({ entry, prsBySet, scale, onEdit, onDelete, onDeleteWorkout }: Props) {
  const [open, setOpen] = useState(false);
  const [withSkipped, setWithSkipped] = useState(false);
  const { logged, skippedOnly } = splitSkipped(entry.exercises);
  const groups = withSkipped ? entry.exercises : logged;
  return (
    <section className="section" aria-label={entry.workout.name}>
      <div className="section-head workout-head">
        <h2 className="h2">{entry.workout.name}</h2>
        <span className="day-meta">
          <span className="meta-text">
            {dayLabel(entry.at.slice(0, 10))} · {timeLabel(entry.at)} · {workoutSummaryText(entry.summary)}
          </span>
          <button type="button" className="link-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide sets" : "Show sets"}
          </button>
          <button type="button" className="link-btn" onClick={onDeleteWorkout}>
            Delete workout
          </button>
        </span>
      </div>
      <ol className="sets">
        {open ? (
          <>
            {groups.map((ex) => (
              <li key={ex.exerciseId} className="ex-group">
                <h3 className="ex-sub">{nameOf(ex.exerciseId)}</h3>
                <ol>
                  {(withSkipped ? ex.sets : ex.done).map((s) => (
                    <HistorySet key={s.id} set={s} hits={prsBySet.get(s.id) ?? []} scale={scale} showName={false} onEdit={() => onEdit(s)} onDelete={() => onDelete(s)} />
                  ))}
                </ol>
              </li>
            ))}
            {entry.summary.skipped > 0 && (
              <li className="ex-more">
                <button type="button" className="link-btn muted" onClick={() => setWithSkipped(!withSkipped)}>
                  {withSkipped ? "Hide skipped" : `Show ${entry.summary.skipped} skipped`}
                </button>
              </li>
            )}
          </>
        ) : (
          <>
            {logged.map((ex) => (
              <li key={ex.exerciseId} className="ex-line">
                <span>{nameOf(ex.exerciseId)}</span>
                <span className="muted">
                  {ex.done.map((s) => `${kg(s.weight)} × ${s.reps}`).join(" · ")}
                  {ex.skipped.length > 0 && ` · ${ex.skipped.length} skipped`}
                </span>
                {ex.done.some((s) => prsBySet.has(s.id)) && <span className="badge">PR</span>}
              </li>
            ))}
            {skippedOnly.length > 0 && <li className="ex-more muted">Skipped: {skippedOnly.map(nameOf).join(", ")}</li>}
          </>
        )}
      </ol>
    </section>
  );
}
