import { cyclePosition, cycleOverview, exerciseById, liftLookups, type OverviewCell, type Plan } from "@barpath/core";
import { useMemo } from "react";
import { useRound } from "../lib/cycle";
import { useSets } from "../lib/store";
import type { CycleWorkouts } from "../lib/workouts";

function cellText(c: OverviewCell) {
  const m = c.main;
  if (!m) return "No work sets";
  const lift = exerciseById(m.exerciseId);
  return `${lift?.name ?? m.exerciseId} ${m.sets}×${m.reps}${m.weight ? ` @ ${m.weight} kg` : ""}`;
}

/** Every session's main lift in every week of the cycle; a cell opens that session at that week. */
export function CycleOverview({ plan, cycle }: { plan: Plan; cycle: CycleWorkouts }) {
  const round = useRound();
  const sets = useSets();
  const lookups = useMemo(() => liftLookups(sets), [sets]);
  const rows = cycleOverview(plan, { round, ...lookups });
  const now = cycle.workouts ? cyclePosition(plan, cycle.workouts)?.cycleWeek : undefined;
  if (rows.length === 0 || plan.sessions.length === 0) return null;

  return (
    <section className="section" aria-labelledby="overview">
      <div className="section-head">
        <h2 className="h2" id="overview">
          Cycle at a glance
        </h2>
        <span>main lift per session · tap to open</span>
      </div>
      <div className="overview-scroll">
        <table className="overview">
          <thead>
            <tr>
              <th scope="col">Week</th>
              {plan.sessions.map((x) => (
                <th key={x.id} scope="col">
                  {x.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.week} className={r.week === now ? "here" : undefined} aria-current={r.week === now ? "step" : undefined}>
                <th scope="row" className={`kind-${r.kind}`}>
                  {r.label}
                  {r.week === now && <span className="chip-now"> · now</span>}
                </th>
                {r.cells.map((c) => (
                  <td key={c.sessionId}>
                    <a href={`#/plans/${plan.id}/${c.sessionId}?week=${r.week}`}>
                      <strong>{cellText(c)}</strong>
                      <span className="muted">
                        {c.main?.top ? "max day · " : ""}
                        {c.hardSets} hard {c.hardSets === 1 ? "set" : "sets"}
                      </span>
                    </a>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
