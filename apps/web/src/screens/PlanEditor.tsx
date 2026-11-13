import { exerciseById, move, newSession, sessionName, setsSummary, toggleDay, type Plan, type PlanSession } from "@barpath/core";
import { deletePlan, savePlan, setActivePlan } from "../lib/plans";
import { useCycleWorkouts } from "../lib/workouts";
import { CycleOverview } from "../ui/CycleOverview";
import { CycleSection } from "../ui/CycleSection";
import { DayToggles } from "../ui/DayToggles";

const outline = (x: PlanSession) =>
  x.exercises.map((e) => `${exerciseById(e.exerciseId)?.short ?? e.exerciseId} ${setsSummary(e.sets)}`).join(", ") || "No exercises yet";

/** `#/plans/<id>`: name, training days and the sessions, each opening its own page. */
export function PlanEditor({ plan }: { plan: Plan }) {
  const save = (next: Plan) => savePlan(next);
  const cycle = useCycleWorkouts(plan);

  function addSession() {
    const session = newSession(crypto.randomUUID(), sessionName(plan));
    save({ ...plan, sessions: [...plan.sessions, session] });
    window.location.hash = `#/plans/${plan.id}/${session.id}`;
  }

  function remove() {
    if (!window.confirm(`Delete ${plan.name} and its sessions? Workouts you've logged stay.`)) return;
    void deletePlan(plan.id);
    window.location.hash = "#/plans";
  }

  return (
    <>
      <header className="page-head">
        <div className="plan-title">
          <p className="eyebrow">
            <span>
              <a href="#/plans">Plans</a>
            </span>
            <span>{plan.active ? "Active" : "Not active"}</span>
          </p>
          <input
            className="title plan-name"
            aria-label="Plan name"
            key={plan.id}
            defaultValue={plan.name}
            maxLength={80}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name && name !== plan.name) save({ ...plan, name });
              else e.target.value = plan.name;
            }}
          />
        </div>
        {!plan.active && (
          <button className="btn primary" type="button" onClick={() => setActivePlan(plan.id)}>
            Train with this plan
          </button>
        )}
      </header>

      <section className="section" aria-labelledby="days">
        <div className="section-head">
          <h2 className="h2" id="days">
            Training days
          </h2>
          <span>{plan.trainingDays.length ? `${plan.trainingDays.length} a week` : "none: sessions loop"}</span>
        </div>
        <DayToggles days={plan.trainingDays} labelledBy="days" onToggle={(d) => save(toggleDay(plan, d))} />
        <p className="muted">Sessions go in order. Miss a day and the session waits for the next training day.</p>
      </section>

      <section className="section" aria-labelledby="sessions">
        <div className="section-head">
          <h2 className="h2" id="sessions">
            Sessions
          </h2>
          <span>in order</span>
        </div>
        <ol className="plan-list">
          {plan.sessions.map((x, i) => (
            <li key={x.id}>
              <a className="plan-list-main" href={`#/plans/${plan.id}/${x.id}`}>
                <strong>{x.name}</strong>
                <span className="muted">{outline(x)}</span>
              </a>
              <button type="button" className="icon-btn" aria-label={`Move ${x.name} up`} disabled={i === 0} onClick={() => save({ ...plan, sessions: move(plan.sessions, i, -1) })}>
                ↑
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Move ${x.name} down`}
                disabled={i === plan.sessions.length - 1}
                onClick={() => save({ ...plan, sessions: move(plan.sessions, i, 1) })}
              >
                ↓
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className="plan-add" aria-label="Add session" onClick={addSession}>
          Session
        </button>
      </section>

      <CycleSection plan={plan} cycle={cycle} />

      <CycleOverview plan={plan} cycle={cycle} />

      <div>
        <button className="btn" type="button" onClick={remove}>
          Delete plan
        </button>
      </div>
    </>
  );
}
