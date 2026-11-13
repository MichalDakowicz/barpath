import { dayLabel, doneCount, exerciseById, historyEntries, kg, PR_LABEL, prTimeline, timeLabel, type Profile } from "@barpath/core";
import { useMemo, useState } from "react";
import { removeSet, removeSets, useSets, type StoredSet } from "../lib/store";
import { useHistoryWorkouts } from "../lib/workouts";
import { HistorySet } from "../ui/HistorySet";
import { HistoryWorkout } from "../ui/HistoryWorkout";
import { LogPr } from "../ui/LogPr";

const PAGE = 14;

export function History({ profile }: { profile: Profile }) {
  const sets = useSets();
  const workouts = useHistoryWorkouts(sets);
  const scale = profile.effort_scale;
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<StoredSet | null>(null);
  const prsBySet = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of prTimeline(sets)) {
      const id = p.set.id;
      m.set(id, [...(m.get(id) ?? []), PR_LABEL[p.kind]]);
    }
    return m;
  }, [sets]);

  const entries = useMemo(() => historyEntries(sets, workouts), [sets, workouts]);
  const count = entries.filter((e) => e.kind === "workout").length;
  const list = entries.slice(0, shown);

  function del(s: StoredSet) {
    const name = exerciseById(s.exerciseId)?.name ?? s.exerciseId;
    if (window.confirm(`Delete ${name} ${kg(s.weight)} kg × ${s.reps}? This can't be undone.`)) removeSet(s.id);
  }

  // The server drops the workout itself once its last set is gone.
  function delWorkout(name: string, workoutSets: StoredSet[]) {
    if (window.confirm(`Delete ${name} with all ${workoutSets.length} sets? This can't be undone.`)) removeSets(workoutSets.map((s) => s.id));
  }

  function edit(s: StoredSet) {
    setEditing(s);
    window.scrollTo(0, 0);
  }

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow">
            <span>History</span>
            <span>
              {count} workout{count === 1 ? "" : "s"}
            </span>
            <span>{doneCount(sets)} sets</span>
          </p>
          <h1 className="title">Every workout you've logged</h1>
        </div>
      </header>

      {editing && <LogPr key={editing.id} lift={editing.exerciseId} profile={profile} editing={editing} onSaved={() => {}} onClose={() => setEditing(null)} />}

      {list.length === 0 ? (
        <section className="empty">
          <h2 className="h2">No workouts yet</h2>
          <p className="muted" style={{ margin: 0 }}>
            Train with the Barpath phone app and every workout shows up here.
          </p>
        </section>
      ) : (
        list.map((e) =>
          e.kind === "workout" ? (
            <HistoryWorkout key={e.workout.id} entry={e} prsBySet={prsBySet} scale={scale} onEdit={edit} onDelete={del} onDeleteWorkout={() => delWorkout(e.workout.name, e.sets)} />
          ) : (
            <section key={e.set.id} className="section" aria-label={e.at.slice(0, 10)}>
              <div className="section-head">
                <h2 className="h2">{dayLabel(e.at.slice(0, 10))}</h2>
                <span>Logged on its own · {timeLabel(e.at)}</span>
              </div>
              <ol className="sets">
                <HistorySet set={e.set} hits={prsBySet.get(e.set.id) ?? []} scale={scale} onEdit={() => edit(e.set)} onDelete={() => del(e.set)} />
              </ol>
            </section>
          ),
        )
      )}

      {entries.length > shown && (
        <button className="btn" type="button" style={{ alignSelf: "flex-start" }} onClick={() => setShown((n) => n + PAGE)}>
          Show older
        </button>
      )}
    </>
  );
}
