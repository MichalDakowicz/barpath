import { exerciseById, newPlan, setsSummary, WEEKDAYS, type Plan } from "@barpath/core";
import { savePlan, usePlans, usePlansError } from "../lib/plans";
import { PlanEditor } from "./PlanEditor";
import "./plans.css";

const days = (p: Plan) => (p.trainingDays.length ? p.trainingDays.map((d) => WEEKDAYS[d - 1]).join(" ") : "Any day");

function create(first: boolean) {
  const plan = newPlan(crypto.randomUUID(), crypto.randomUUID(), new Date().toISOString());
  savePlan({ ...plan, active: first });
  window.location.hash = `#/plans/${plan.id}`;
}

/** `#/plans` lists plans; `#/plans/<id>` edits one. */
export function Plans({ planId }: { planId?: string }) {
  const plans = [...usePlans()].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  const error = usePlansError();
  const open = planId ? plans.find((p) => p.id === planId) : undefined;

  if (open) return <PlanEditor plan={open} error={error} />;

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
        <button className="btn primary" type="button" onClick={() => create(plans.length === 0)}>
          New plan
        </button>
      </header>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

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
              <p className="label">{days(p)}</p>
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
