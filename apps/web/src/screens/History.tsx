import { byDay, dayLabel, daySummary, effortText, exerciseById, setKindInfo, kg, PR_LABEL, prTimeline, targetText, timeLabel, type Profile } from "@barpath/core";
import { useMemo, useState } from "react";
import { removeSet, removeSets, useSets, type StoredSet } from "../lib/store";
import { LogPr } from "../ui/LogPr";

const PAGE = 14;

export function History({ profile }: { profile: Profile }) {
  const sets = useSets();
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

  const days = byDay(sets);
  const list = days.slice(0, shown);

  function del(s: StoredSet) {
    const name = exerciseById(s.exerciseId)?.name ?? s.exerciseId;
    if (window.confirm(`Delete ${name} ${kg(s.weight)} kg × ${s.reps}? This can't be undone.`)) removeSet(s.id);
  }

  function delDay(day: string, daySets: StoredSet[]) {
    if (window.confirm(`Delete all ${daySets.length} sets from ${dayLabel(day)}? This can't be undone.`)) removeSets(daySets.map((s) => s.id));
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
            <span>{days.length} training days</span>
            <span>{sets.length} sets</span>
          </p>
          <h1 className="title">Every set you've logged</h1>
        </div>
      </header>

      {editing && <LogPr key={editing.id} lift={editing.exerciseId} profile={profile} editing={editing} onSaved={() => {}} onClose={() => setEditing(null)} />}

      {list.length === 0 ? (
        <section className="empty">
          <h2 className="h2">No sets yet</h2>
          <p className="muted" style={{ margin: 0 }}>
            Train with the Barpath phone app and every set shows up here.
          </p>
        </section>
      ) : (
        list.map(([day, daySets]) => {
          const ordered = daySets;
          return (
            <section key={day} className="section" aria-label={day}>
              <div className="section-head">
                <h2 className="h2">{dayLabel(day)}</h2>
                <span className="day-meta">
                  {daySummary(ordered)}
                  <button type="button" className="link-btn" onClick={() => delDay(day, ordered)}>
                    Delete day
                  </button>
                </span>
              </div>
              <ol className="sets">
                {ordered.map((s) => {
                  const hits = prsBySet.get(s.id) ?? [];
                  return (
                    <li key={s.id}>
                      <span className="n">{timeLabel(s.at)}</span>
                      <span>
                        <span className={s.skipped ? "w skipped" : "w"}>
                          {kg(s.weight)} × {s.reps}
                        </span>{" "}
                        <span className="muted">
                          {exerciseById(s.exerciseId)?.name ?? s.exerciseId}
                          {s.kind && ` · ${setKindInfo(s.kind).name}`}
                          {s.rpe !== undefined && ` · ${effortText(s.rpe, scale)}`}
                          {s.skipped ? " · skipped" : targetText(s, scale) ? ` · ${targetText(s, scale)}` : ""}
                        </span>
                      </span>
                      <span className="row" style={{ gap: 8 }}>
                        {hits.map((h) => (
                          <span key={h} className="badge">
                            {h}
                          </span>
                        ))}
                        <button className="icon-btn" type="button" onClick={() => edit(s)} aria-label="Edit set">
                          ✎
                        </button>
                        <button className="icon-btn" type="button" onClick={() => del(s)} aria-label="Delete set">
                          ✕
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })
      )}

      {days.length > shown && (
        <button className="btn" type="button" style={{ alignSelf: "flex-start" }} onClick={() => setShown((n) => n + PAGE)}>
          Show older days
        </button>
      )}
    </>
  );
}
