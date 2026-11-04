import type { LoggedSet } from "@barpath/core";
import { EXERCISES, exerciseById, type Exercise } from "../lib/exercises";
import { daysAgo, when } from "../lib/format";
import { PR_LABEL, prTimeline, summarize } from "../lib/prs";
import { useSets } from "../lib/store";
import { e1rmSeries, Spark } from "../ui/charts";

const MAIN_LIFTS = ["squat", "bench", "deadlift", "ohp"];

/** Main lift trained longest ago (or never) is the one to nudge the user toward. */
function nextLift(sets: LoggedSet[]): { ex: Exercise; last: LoggedSet | null } {
  let pick: { ex: Exercise; last: LoggedSet | null } | null = null;
  for (const id of MAIN_LIFTS) {
    const ex = exerciseById(id)!;
    const last = [...sets].reverse().find((s) => s.exerciseId === id) ?? null;
    if (!last) return { ex, last };
    if (!pick || last.at < pick.last!.at) pick = { ex, last };
  }
  return pick ?? { ex: EXERCISES[0]!, last: null };
}

function Hype({ sets }: { sets: LoggedSet[] }) {
  const today = new Date().toISOString().slice(0, 10);
  const doneToday = sets.filter((s) => s.at.startsWith(today)).length;

  if (doneToday > 0) {
    return (
      <section className="hype" aria-label="Today">
        <p className="eyebrow" style={{ margin: 0 }}>
          <span>Today</span>
          <span>Session in progress</span>
        </p>
        <h1 className="mega sm">
          Nice. <span className="sticker-word green">{doneToday} sets</span> in.
        </h1>
        <div className="hype-foot">
          <p className="lead">Every set counts toward your maxes. Got one more in you? Keep logging on your phone.</p>
          <a className="btn primary big" href="#/history">
            See today <span className="arrow">→</span>
          </a>
        </div>
      </section>
    );
  }

  const { ex, last } = nextLift(sets);
  const days = last ? daysAgo(last.at) : null;
  return (
    <section className="hype" aria-label="Next workout">
      <p className="eyebrow" style={{ margin: 0 }}>
        <span>Today</span>
        <span>{days === null ? "Not trained yet" : `Last ${ex.short} ${when(last!.at)}`}</span>
      </p>
      <h1 className="mega sm">
        Time to <span className={`sticker-word ${ex.accent}`}>{ex.short}.</span>
      </h1>
      <div className="hype-foot">
        <p className="lead">
          {days === null
            ? `No ${ex.name.toLowerCase()} logged yet. Start a session in the Barpath app and it starts tracking your max.`
            : days >= 5
              ? `${days} days since your last ${ex.short}. Grab your phone, the bar is waiting.`
              : `Your ${ex.short} has waited longest. Start it in the Barpath app.`}
        </p>
        {last && (
          <a className="btn big" href={`#/records/${ex.id}`}>
            Your {ex.short} numbers <span className="arrow">→</span>
          </a>
        )}
      </div>
    </section>
  );
}

export function Today() {
  const sets = useSets();
  const lifts = summarize(sets);
  const recent = prTimeline(sets).filter((p) => daysAgo(p.set.at) <= 7);

  return (
    <>
      <Hype sets={sets} />

      <section className="section" aria-labelledby="maxes">
        <div className="section-head">
          <h2 className="h2" id="maxes">
            Your maxes
          </h2>
          <span>{recent.length} PRs this week</span>
        </div>
        {lifts.length === 0 ? (
          <div className="empty">
            <h3 className="h2">Nothing here yet.</h3>
            <p className="muted" style={{ margin: 0 }}>
              Train with the Barpath phone app and your maxes land here.
            </p>
          </div>
        ) : (
          <div className="wall">
            {lifts.map((l) => {
              const ex = exerciseById(l.exerciseId);
              const fresh = l.lastPr && daysAgo(l.lastPr.set.at) <= 7;
              return (
                <a key={l.exerciseId} className={`card ${ex?.accent ?? ""}`} href={`#/records/${l.exerciseId}`}>
                  {fresh && <span className="sticker">New PR!</span>}
                  <span className="label">{ex?.name ?? l.exerciseId}</span>
                  <span className="big-num">
                    {Math.round(l.e1rm)}
                    <small>kg</small>
                  </span>
                  <Spark points={e1rmSeries(l.sets)} />
                  <span className="meta">{l.lastPr ? `${PR_LABEL[l.lastPr.kind]} ${when(l.lastPr.set.at)}` : "No PR yet"}</span>
                </a>
              );
            })}
          </div>
        )}
      </section>

      <section className="note" aria-label="Coach">
        <span className="avatar" aria-hidden="true">C</span>
        <div>
          <span className="hand">Coach is coming soon</span>
          <p style={{ margin: "8px 0 0" }}>
            Plans, weekly reviews and the “is today a max day?” call arrive once your LLM key is connected. Your goal and coach
            tone already live in your profile.
          </p>
        </div>
      </section>
    </>
  );
}

