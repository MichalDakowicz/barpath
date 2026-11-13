import { addExercise, cycleWeeks, EXERCISES, move, previousLabels, removeExercise, removeSession, updateExercise, updateSession, type Plan, type PlanSession } from "@barpath/core";
import { useState } from "react";
import { savePlan } from "../lib/plans";
import { useSets } from "../lib/store";
import { useCycleWorkouts } from "../lib/workouts";
import { ExerciseTable } from "../ui/ExerciseTable";
import { LiftSearch } from "../ui/LiftSearch";
import { WeekPicker } from "../ui/WeekPicker";

/** `#/plans/<id>/<session>`: one session's exercises and their planned sets. */
export function SessionPage({ plan, session, week: start = null }: { plan: Plan; session: PlanSession; week?: number | null }) {
  const [picking, setPicking] = useState(false);
  const [picked, setWeek] = useState<number | null>(start);
  const sets = useSets();
  const cycle = useCycleWorkouts(plan);
  // A week that a shorter cycle no longer has goes back to the template.
  const week = picked !== null && picked < cycleWeeks(plan.blocks ?? []) ? picked : null;
  if (picked !== null && week === null) setWeek(null);
  const save = (next: PlanSession) => savePlan(updateSession(plan, session.id, () => next));

  function remove() {
    if (!window.confirm(`Delete ${session.name} and its exercises?`)) return;
    savePlan(removeSession(plan, session.id));
    window.location.hash = `#/plans/${plan.id}`;
  }

  return (
    <>
      <header className="page-head">
        <div className="plan-title">
          <p className="eyebrow">
            <span>
              <a href="#/plans">Plans</a>
            </span>
            <span>
              <a href={`#/plans/${plan.id}`}>{plan.name}</a>
            </span>
          </p>
          <input
            className="title plan-name"
            aria-label="Session name"
            key={session.id}
            defaultValue={session.name}
            maxLength={40}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name && name !== session.name) save({ ...session, name });
              else e.target.value = session.name;
            }}
          />
        </div>
      </header>

      {plan.blocks?.length ? <WeekPicker plan={plan} session={session} cycle={cycle} week={week} onPick={setWeek} /> : null}

      {week === null && (
        <section className="section" aria-labelledby="exercises">
          <div className="section-head">
            <h2 className="h2" id="exercises">
              Exercises
            </h2>
            <span>leave kg blank to start from last time</span>
          </div>
          {session.exercises.length === 0 ? (
            <div className="empty">
              <p>No exercises yet. Add one, then set its reps and weights.</p>
            </div>
          ) : (
            <div className="plan-ex-list">
              {session.exercises.map((e, i) => (
                <ExerciseTable
                  key={`${e.exerciseId}-${i}`}
                  exercise={e}
                  previous={previousLabels(sets, e.exerciseId)}
                  first={i === 0}
                  last={i === session.exercises.length - 1}
                  onChange={(next) => save(updateExercise(session, i, () => next))}
                  onMove={(by) => save({ ...session, exercises: move(session.exercises, i, by) })}
                  onRemove={() => save(removeExercise(session, i))}
                />
              ))}
            </div>
          )}
          {picking ? (
            <div className="add-exercise">
            <div className="chips" role="group" aria-label="Add exercise">
              {EXERCISES.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className="chip"
                  onClick={() => {
                    save(addExercise(session, x.id));
                    setPicking(false);
                  }}
                >
                  {x.name}
                </button>
              ))}
            </div>
            <LiftSearch
              onPick={(x) => {
                save(addExercise(session, x.id));
                setPicking(false);
              }}
            />
            </div>
          ) : (
            <button type="button" className="plan-add" aria-label="Add exercise" onClick={() => setPicking(true)}>
              Exercise
            </button>
          )}
        </section>
      )}

      {plan.sessions.length > 1 && (
        <div>
          <button className="btn" type="button" onClick={remove}>
            Delete session
          </button>
        </div>
      )}
    </>
  );
}
