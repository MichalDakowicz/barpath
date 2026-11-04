import { useMemo, useState } from "react";
import { exerciseById } from "../lib/exercises";
import { kg } from "../lib/format";
import { PR_LABEL, prTimeline } from "../lib/prs";
import { removeSet, useSets, type StoredSet } from "../lib/store";

const PAGE = 14;

const dayFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

export function History() {
  const sets = useSets();
  const [shown, setShown] = useState(PAGE);
  const prsBySet = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of prTimeline(sets)) {
      const id = (p.set as StoredSet).id;
      m.set(id, [...(m.get(id) ?? []), PR_LABEL[p.kind]]);
    }
    return m;
  }, [sets]);

  const days = new Map<string, StoredSet[]>();
  for (const s of [...sets].reverse()) {
    const day = s.at.slice(0, 10);
    days.set(day, [...(days.get(day) ?? []), s]);
  }
  const list = [...days.entries()].slice(0, shown);

  function del(s: StoredSet) {
    const name = exerciseById(s.exerciseId)?.name ?? s.exerciseId;
    if (window.confirm(`Delete ${name} ${kg(s.weight)} kg × ${s.reps}? This can't be undone.`)) removeSet(s.id);
  }

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow">
            <span>History</span>
            <span>{days.size} training days</span>
            <span>{sets.length} sets</span>
          </p>
          <h1 className="title">Every set you've logged</h1>
        </div>
      </header>

      {list.length === 0 ? (
        <section className="empty">
          <h2 className="h2">No sets yet</h2>
          <p className="muted" style={{ margin: 0 }}>
            Train with the Barpath phone app and every set shows up here.
          </p>
        </section>
      ) : (
        list.map(([day, daySets]) => {
          const ordered = [...daySets].reverse();
          const volume = ordered.reduce((sum, s) => sum + s.weight * s.reps, 0);
          return (
            <section key={day} className="section" aria-label={day}>
              <div className="section-head">
                <h2 className="h2">{dayFmt.format(new Date(day))}</h2>
                <span>
                  {ordered.length} sets · {kg(volume)} kg
                </span>
              </div>
              <ol className="sets">
                {ordered.map((s) => {
                  const hits = prsBySet.get(s.id) ?? [];
                  return (
                    <li key={s.id}>
                      <span className="n">{timeFmt.format(new Date(s.at))}</span>
                      <span>
                        <span className="w">
                          {kg(s.weight)} × {s.reps}
                        </span>{" "}
                        <span className="muted">
                          {exerciseById(s.exerciseId)?.name ?? s.exerciseId}
                          {s.rpe !== undefined && ` · RPE ${s.rpe}`}
                        </span>
                      </span>
                      <span className="row" style={{ gap: 8 }}>
                        {hits.map((h) => (
                          <span key={h} className="badge">
                            {h}
                          </span>
                        ))}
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

      {days.size > shown && (
        <button className="btn" type="button" style={{ alignSelf: "flex-start" }} onClick={() => setShown((n) => n + PAGE)}>
          Show older days
        </button>
      )}
    </>
  );
}
