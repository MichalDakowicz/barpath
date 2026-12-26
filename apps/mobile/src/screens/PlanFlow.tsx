import { addExercise, updateSession, type PlateStock } from "@barpath/core";
import { savePlan, usePlans } from "../lib/plans";
import { ExercisePicker } from "./ExercisePicker";
import { PlanEditor } from "./PlanEditor";
import { SessionEditor } from "./SessionEditor";

/** Where you are inside a plan: the plan, one session, or picking an exercise for it. */
export interface PlanRoute {
  planId: string;
  sessionId?: string;
  picking?: boolean;
  /** The week of the cycle the session opens at, from 0; without it, the template. */
  week?: number;
}

/** One level up; null when already on the plan's own page. */
export function planRouteUp(r: PlanRoute): PlanRoute | null {
  if (r.picking) return { planId: r.planId, sessionId: r.sessionId };
  if (r.sessionId) return { planId: r.planId };
  return null;
}

/** Plan pages, one level per page: plan → session (→ exercise list when adding one). */
export function PlanFlow({ route, onRoute, onExit, bar, plates }: { route: PlanRoute; onRoute: (r: PlanRoute) => void; onExit: () => void; bar: number; plates: readonly PlateStock[] }) {
  const plan = usePlans().find((p) => p.id === route.planId);
  const { planId, sessionId, picking, week } = route;
  const session = plan?.sessions.find((x) => x.id === sessionId);

  if (!sessionId) return <PlanEditor planId={planId} onSession={(id) => onRoute({ planId, sessionId: id })} onDone={onExit} />;

  if (picking && plan && session) {
    return (
      <ExercisePicker
        sessionName={session.name}
        onPick={(id) => {
          savePlan(updateSession(plan, session.id, (x) => addExercise(x, id)));
          onRoute({ planId, sessionId });
        }}
      />
    );
  }

  return (
    <SessionEditor
      planId={planId}
      sessionId={sessionId}
      startWeek={week}
      onAddExercise={() => onRoute({ planId, sessionId, picking: true })}
      onDone={() => onRoute({ planId })}
      bar={bar}
      plates={plates}
    />
  );
}
