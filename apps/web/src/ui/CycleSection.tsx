import { addStrengthCycle, BLOCK_LABEL, blockWeeksRange, cyclePosition, cycleWeeks, removeCycle, restartCycle, setPlanBlockWeeks, type Plan } from "@barpath/core";
import { savePlan } from "../lib/plans";
import type { CycleWorkouts } from "../lib/workouts";

/** The plan's strength cycle: add one, set each block's length, see where you are, start over or remove it. */
export function CycleSection({ plan, cycle }: { plan: Plan; cycle: CycleWorkouts }) {
  const blocks = plan.blocks ?? [];
  const at = cycle.workouts ? cyclePosition(plan, cycle.workouts) : null;
  const now = () => new Date().toISOString();

  function startOver() {
    if (window.confirm("Start the cycle over from week 1? Workouts you've logged stay.")) savePlan(restartCycle(plan, now()));
  }

  function remove() {
    if (window.confirm(`Remove the cycle from ${plan.name}? The sessions stay and train the same every week.`)) savePlan(removeCycle(plan));
  }

  return (
    <section className="section" aria-labelledby="cycle">
      <div className="section-head">
        <h2 className="h2" id="cycle">
          Strength cycle
        </h2>
        <span>{blocks.length ? `${cycleWeeks(blocks)} weeks${at && at.cycle > 1 ? ` · cycle ${at.cycle}` : ""}` : "off"}</span>
      </div>
      {blocks.length === 0 ? (
        <>
          <p className="muted">A cycle builds up for weeks, takes a deload, pushes harder, then tests a max. Your sessions stay the weekly template and each week's sets are worked out from it.</p>
          <div>
            <button className="btn" type="button" onClick={() => savePlan(addStrengthCycle(plan, () => crypto.randomUUID(), now()))}>
              Add strength cycle
            </button>
          </div>
        </>
      ) : (
        <>
          {cycle.error && (
            <p className="alert" role="alert">
              {cycle.error}
            </p>
          )}
          <ol className="cycle-strip">
            {blocks.map((b, i) => {
              const here = at?.blockIndex === i;
              const range = blockWeeksRange(at, i, b);
              return (
                <li key={b.id} className={`cycle-block kind-${b.kind}${here ? " here" : ""}`} aria-current={here ? "step" : undefined}>
                  <span className="label">{BLOCK_LABEL[b.kind]}</span>
                  <div className="cycle-weeks">
                    <button type="button" className="icon-btn" aria-label={`Fewer weeks of ${BLOCK_LABEL[b.kind]}`} disabled={b.weeks <= range.min} onClick={() => savePlan(setPlanBlockWeeks(plan, b.id, b.weeks - 1))}>
                      −
                    </button>
                    <strong>
                      {b.weeks}
                      <small> {b.weeks === 1 ? "week" : "weeks"}</small>
                    </strong>
                    <button type="button" className="icon-btn" aria-label={`More weeks of ${BLOCK_LABEL[b.kind]}`} disabled={b.weeks >= range.max} onClick={() => savePlan(setPlanBlockWeeks(plan, b.id, b.weeks + 1))}>
                      +
                    </button>
                  </div>
                  {here && at && <span className="cycle-here">You are here · week {at.week + 1} of {at.weeks}</span>}
                </li>
              );
            })}
          </ol>
          <div className="cycle-actions">
            <button className="btn" type="button" onClick={startOver}>
              Start over
            </button>
            <button className="btn" type="button" onClick={remove}>
              Remove cycle
            </button>
          </div>
        </>
      )}
    </section>
  );
}
