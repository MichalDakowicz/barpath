import { cycleWeeks, exerciseById, setsSummary, WEEKDAYS, type Plan } from "@barpath/core";
import { usePlans, usePlansError } from "../lib/plans";
import { NewPlan } from "./NewPlan";
import { PlanEditor } from "./PlanEditor";
import { SessionPage } from "./SessionPage";
import "./plans.css";

const days = (p: Plan) => (p.trainingDays.length ? p.trainingDays.map((d) => WEEKDAYS[d - 1]).join(" ") : "Any day");

/** `#/plans` lists plans; deeper routes open one page per level: new plan, plan, session. */
export function Plans({ planId, sessionId }: { planId?: string; sessionId?: string }) {
  const plans = [...usePlans()].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  const error = usePlansError();
  const open = planId ? plans.find((p) => p.id === planId) : undefined;
  // `<session>?week=N` opens the session at week N of the cycle.
  const [sessionKey = "", query] = (sessionId ?? "").split("?");
  const week = Number(new URLSearchParams(query).get("week") ?? NaN);
  const session = open?.sessions.find((x) => x.id === sessionKey);
  const alert = error && (
    <p className="alert" role="alert">
      {error}
    </p>
  );

  if (planId === "new") return <NewPlan first={plans.length === 0} />;
  if (open) {
    return (
      <>
        {alert}
        {session ? <SessionPage key={`${session.id}${query ?? ""}`} plan={open} session={session} week={Number.isInteger(week) && week >= 0 ? week : null} /> : <PlanEditor plan={open} />}
      </>
    );
  }

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow">
            <span>Plans</span>
            <span>{plans.length} saved</span>
          </p>
          <h1 className="title">Your plans</h1>
        </div>
        <a className="btn primary" href="#/plans/new">
          New plan
        </a>
      </header>

      {alert}

      {plans.length === 0 ? (
        <div className="empty">
          <h2 className="h2">No plan yet</h2>
          <p>Build your week: sessions, exercises and the sets you aim for. The phone then tells you what's next.</p>
        </div>
      ) : (
        <div className="wall">
          {plans.map((p) => (
            <a key={p.id} className="card" href={`#/plans/${p.id}`}>
              <div className="plan-card-top">
                <h2 className="h2">{p.name}</h2>
                {p.active && <span className="badge">Active</span>}
              </div>
              <p className="label">
                {days(p)}
                {p.blocks?.length ? ` · ${cycleWeeks(p.blocks)}-week cycle` : ""}
              </p>
              <ul className="plan-card-sessions">
                {p.sessions.map((x) => (
                  <li key={x.id}>
                    <strong>{x.name}</strong> {x.exercises.map((e) => `${exerciseById(e.exerciseId)?.short ?? e.exerciseId} ${setsSummary(e.sets)}`).join(", ") || "empty"}
                  </li>
                ))}
              </ul>
            </a>
          ))}
        </div>
      )}
    </>
  );
}
