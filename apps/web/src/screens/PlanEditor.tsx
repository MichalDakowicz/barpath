import { move, newSession, removeSession, sessionName, toggleDay, updateSession, WEEKDAYS, type Plan } from "@barpath/core";
import { deletePlan, savePlan, setActivePlan } from "../lib/plans";
import { SessionCard } from "../ui/SessionCard";

/** Edit a plan in place; changes save as you go. */
export function PlanEditor({ plan, error }: { plan: Plan; error: string | null }) {
  const save = (next: Plan) => savePlan(next);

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
            <span>{plan.sessions.length === 1 ? "1 session" : `${plan.sessions.length} sessions`}</span>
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

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <section className="section" aria-labelledby="days">
        <div className="section-head">
          <h2 className="h2" id="days">
            Training days
          </h2>
          <span>{plan.trainingDays.length ? `${plan.trainingDays.length} a week` : "none: sessions loop"}</span>
        </div>
        <div className="plan-days" role="group" aria-labelledby="days">
          {WEEKDAYS.map((label, i) => (
            <button key={label} type="button" aria-pressed={plan.trainingDays.includes(i + 1)} onClick={() => save(toggleDay(plan, i + 1))}>
              {label}
            </button>
          ))}
        </div>
        <p className="muted">Sessions go in order. Miss a day and the session waits for the next training day.</p>
      </section>

      <section className="section" aria-labelledby="sessions">
        <div className="section-head">
          <h2 className="h2" id="sessions">
            Sessions
          </h2>
          <span>in order</span>
        </div>
        <div className="plan-grid">
          {plan.sessions.map((x, i) => (
            <SessionCard
              key={x.id}
              session={x}
              index={i}
              count={plan.sessions.length}
              onChange={(next) => save(updateSession(plan, x.id, () => next))}
              onMove={(by) => save({ ...plan, sessions: move(plan.sessions, i, by) })}
              onRemove={() => save(removeSession(plan, x.id))}
            />
          ))}
          <button
            type="button"
            className="plan-add-session"
            onClick={() => save({ ...plan, sessions: [...plan.sessions, newSession(crypto.randomUUID(), sessionName(plan))] })}
          >
            + Session
          </button>
        </div>
      </section>

      <div>
        <button className="btn" type="button" onClick={remove}>
          Delete plan
        </button>
      </div>
    </>
  );
}
