import { useState } from "react";
import { newPlan, toggleDay } from "@barpath/core";
import { savePlan } from "../lib/plans";
import { DayToggles } from "../ui/DayToggles";

/** `#/plans/new`: name the plan and pick training days; sessions come on the plan's page. */
export function NewPlan({ first }: { first: boolean }) {
  const [draft, setDraft] = useState(() => ({ ...newPlan(crypto.randomUUID(), crypto.randomUUID(), new Date().toISOString()), name: "" }));

  function create(e: React.FormEvent) {
    e.preventDefault();
    savePlan({ ...draft, name: draft.name.trim() || "My plan", active: first });
    window.location.hash = `#/plans/${draft.id}`;
  }

  return (
    <form className="plan-new" onSubmit={create}>
      <header className="page-head">
        <div>
          <p className="eyebrow">
            <span>
              <a href="#/plans">Plans</a>
            </span>
            <span>New</span>
          </p>
          <h1 className="title">New plan</h1>
        </div>
      </header>

      <section className="section" aria-labelledby="new-name">
        <div className="section-head">
          <h2 className="h2" id="new-name">
            Name
          </h2>
        </div>
        <input
          className="text-input"
          aria-labelledby="new-name"
          value={draft.name}
          placeholder="Push pull legs"
          maxLength={80}
          autoFocus
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </section>

      <section className="section" aria-labelledby="new-days">
        <div className="section-head">
          <h2 className="h2" id="new-days">
            Training days
          </h2>
          <span>{draft.trainingDays.length ? `${draft.trainingDays.length} a week` : "optional"}</span>
        </div>
        <DayToggles days={draft.trainingDays} labelledBy="new-days" onToggle={(d) => setDraft(toggleDay(draft, d))} />
        <p className="muted">No days picked: the sessions just loop, one per workout.</p>
      </section>

      <div>
        <button className="btn primary big" type="submit">
          Create plan
        </button>
      </div>
    </form>
  );
}
