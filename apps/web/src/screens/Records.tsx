import { useState } from "react";
import { bestE1rm, bySet, daysAgo, e1rmSeries, EXERCISES, kg, kgHalf, PERIODS, PR_LABEL, pointsIn, prTimeline, repMaxes, when, type Period, type Profile, type StoredSet } from "@barpath/core";
import { useSets } from "../lib/store";
import { LiftPicker } from "../ui/LiftPicker";
import { LogPr } from "../ui/LogPr";
import { Pills } from "../ui/Pills";
import { PrAttempt } from "../ui/PrAttempt";
import { PrRow } from "../ui/PrRow";
import { TopBarbell } from "../ui/TopBarbell";
import { TrendChart } from "../ui/TrendChart";

const REPS = Array.from({ length: 12 }, (_, i) => i + 1);

export function Records({ focus, profile }: { focus?: string; profile: Profile }) {
  const sets = useSets();
  const [period, setPeriod] = useState<Period>("6m");
  /** "new" logs a PR; a set means editing it. */
  const [form, setForm] = useState<"new" | StoredSet | null>(null);
  const timeline = prTimeline(sets);
  const logged = EXERCISES.filter((e) => sets.some((s) => s.exerciseId === e.id));
  const current = logged.find((e) => e.id === focus) ?? logged[0];

  const logForm = form && (
    <LogPr
      key={form === "new" ? "new" : form.id}
      lift={current?.id ?? EXERCISES[0]!.id}
      profile={profile}
      editing={form === "new" ? undefined : form}
      onSaved={(id) => (window.location.hash = `#/records/${id}`)}
      onClose={() => setForm(null)}
    />
  );
  const edit = (s: StoredSet) => {
    setForm(s);
    window.scrollTo(0, 0);
  };
  const logButton = !form && (
    <button className="btn primary" type="button" onClick={() => setForm("new")}>
      Log a PR
    </button>
  );

  if (!current) {
    return (
      <>
        <section className="empty">
          <h1 className="title">No records yet</h1>
          <p className="muted" style={{ margin: 0 }}>
            Every set you log in the Barpath phone app is checked for a PR the moment you save it. Got a max from before? Log it
            here.
          </p>
          {logButton && <div>{logButton}</div>}
        </section>
        {logForm}
      </>
    );
  }

  const own = sets.filter((s) => s.exerciseId === current.id);
  const reps = repMaxes(own);
  const top = bestE1rm(own) ?? 0;
  const tested = reps.get(1);
  const prs = timeline.filter((p) => p.set.exerciseId === current.id);
  const prDays = new Set(prs.map((p) => p.set.at.slice(0, 10)));
  const groups = bySet(prs);
  const lastGroup = groups[groups.length - 1];
  const lastPr = lastGroup && { set: lastGroup.set, ...lastGroup.hits[0]! };
  const points = pointsIn(e1rmSeries(own), period);

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow">
            <span>Records</span>
            <span>{groups.length === 1 ? "1 PR" : `${groups.length} PRs`} total</span>
          </p>
          <div className="title-row">
            <h1 className="title">{current.name}</h1>
            {logButton}
          </div>
        </div>
        <LiftPicker lifts={logged} value={current.id} onPick={(id) => (window.location.hash = `#/records/${id}`)} />
      </header>

      {logForm}

      {current.barbell && <TopBarbell sets={own} profile={profile} />}

      <section className="stats" aria-label="Summary">
        <div className={`card ${current.accent}`}>
          <span className="label">Estimated max</span>
          <span className="big-num">
            {kgHalf(top)}
            <small>kg</small>
          </span>
          <span className="meta">From sets of 10 reps or fewer, with RPE</span>
        </div>
        <div className="card">
          <span className="label muted">Tested 1RM</span>
          <span className="big-num">
            {tested === undefined ? "–" : kg(tested)}
            <small>kg</small>
          </span>
          <span className="meta muted">{tested === undefined ? "No single logged yet" : "Heaviest single you've lifted"}</span>
        </div>
        <div className="card">
          {lastPr && daysAgo(lastPr.set.at) <= 7 && <span className="sticker">Hot!</span>}
          <span className="label muted">Latest PR</span>
          <span className="big-num">
            {lastPr ? kgHalf(lastPr.value) : "–"}
            <small>kg</small>
          </span>
          <span className="meta muted">{lastPr ? `${PR_LABEL[lastPr.kind]}, ${when(lastPr.set.at)}` : "None yet"}</span>
        </div>
      </section>

      <PrAttempt lift={current} sets={own} profile={profile} />

      <section className="section" aria-labelledby="trend">
        <div className="section-head">
          <h2 className="h2" id="trend">
            Strength trend
          </h2>
          <Pills label="Period" options={PERIODS} value={period} onChange={setPeriod} />
        </div>
        <div className="chart">
          <TrendChart points={points} prDays={prDays} />
          {points.length > 1 && <p className="chart-key">orange = new PR</p>}
        </div>
      </section>

      <section className="section" aria-labelledby="repmax">
        <div className="section-head">
          <h2 className="h2" id="repmax">
            Rep maxes
          </h2>
          <span>best weight for N reps, kg</span>
        </div>
        <div className="tbl">
          <table>
            <thead>
              <tr>
                <th scope="col">Reps</th>
                {REPS.map((r) => (
                  <th key={r} scope="col">
                    {r}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Weight</th>
                {REPS.map((r) => {
                  const v = reps.get(r);
                  const fresh = prs.some((p) => p.kind !== "e1rm" && p.set.reps === r && daysAgo(p.set.at) <= 7);
                  return (
                    <td key={r} className={fresh ? "hot" : undefined}>
                      {v === undefined ? "–" : kg(v)}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="section" aria-labelledby="history">
        <div className="section-head">
          <h2 className="h2" id="history">
            Latest PRs
          </h2>
          <a href={`#/records/prs/${current.id}`}>All PRs →</a>
        </div>
        {groups.length ? (
          <ol className="sets pr-list">
            {groups
              .slice(-8)
              .reverse()
              .map((g) => (
                <PrRow key={g.set.id} pr={g} onEdit={edit} />
              ))}
          </ol>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            No PRs yet. The first set of a lift sets the bar; beat it next time.
          </p>
        )}
      </section>
    </>
  );
}
