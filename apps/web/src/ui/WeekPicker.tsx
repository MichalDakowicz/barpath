import { cyclePosition, weekAt, type Plan, type PlanSession } from "@barpath/core";
import { weekChips } from "../lib/cycle";
import { useWorkouts } from "../lib/workouts";
import { PrescribedSession } from "./PrescribedSession";

/** Preview of the session in each week of the cycle: chips for the weeks and that week's sets below. */
export function WeekPicker({ plan, session, week, onPick }: { plan: Plan; session: PlanSession; week: number | null; onPick: (week: number | null) => void }) {
  const blocks = plan.blocks ?? [];
  const now = cyclePosition(plan, useWorkouts())?.cycleWeek;
  const at = week === null ? null : weekAt(blocks, week);
  return (
    <section className="section" aria-labelledby="weeks">
      <div className="section-head">
        <h2 className="h2" id="weeks">
          Week
        </h2>
        <span>{at ? "preview, edit the template" : "the template you edit"}</span>
      </div>
      <div className="chips" role="group" aria-labelledby="weeks">
        <button type="button" className="chip" aria-pressed={week === null} onClick={() => onPick(null)}>
          Template
        </button>
        {weekChips(blocks).map((c) => (
          <button key={c.week} type="button" className="chip" aria-pressed={week === c.week} onClick={() => onPick(c.week)}>
            {c.label}
            {c.week === now && <span className="chip-now"> · now</span>}
          </button>
        ))}
      </div>
      {at && <PrescribedSession session={session} kind={at.block.kind} week={at.week} />}
    </section>
  );
}
