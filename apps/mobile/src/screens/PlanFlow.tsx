import { addExercise, updateSession } from "@barpath/core";
import { savePlan, usePlans } from "../lib/plans";
import { ExerciseEditor } from "./ExerciseEditor";
import { ExercisePicker } from "./ExercisePicker";
import { PlanEditor } from "./PlanEditor";
import { SessionEditor } from "./SessionEditor";

/** Where you are inside a plan: the plan, one session, or one exercise (or picking one). */
export interface PlanRoute {
  planId: string;
  sessionId?: string;
  exercise?: number | "pick";
}

/** One level up; null when already on the plan's own page. */
export function planRouteUp(r: PlanRoute): PlanRoute | null {
  if (r.exercise !== undefined) return { planId: r.planId, sessionId: r.sessionId };
  if (r.sessionId) return { planId: r.planId };
  return null;
}

/** Plan pages, one level per page: plan → session → exercise. */
export function PlanFlow({ route, onRoute, onExit }: { route: PlanRoute; onRoute: (r: PlanRoute) => void; onExit: () => void }) {
  const plan = usePlans().find((p) => p.id === route.planId);
  const { planId, sessionId, exercise } = route;
  const session = plan?.sessions.find((x) => x.id === sessionId);

  if (!sessionId) return <PlanEditor planId={planId} onSession={(id) => onRoute({ planId, sessionId: id })} onDone={onExit} />;

  if (exercise === "pick" && plan && session) {
    return (
      <ExercisePicker
        sessionName={session.name}
        onPick={(id) => {
          savePlan(updateSession(plan, session.id, (x) => addExercise(x, id)));
          onRoute({ planId, sessionId, exercise: session.exercises.length });
        }}
      />
    );
  }

  if (typeof exercise === "number") {
    return <ExerciseEditor planId={planId} sessionId={sessionId} index={exercise} onDone={() => onRoute({ planId, sessionId })} />;
  }

  return (
    <SessionEditor
      planId={planId}
      sessionId={sessionId}
      onExercise={(i) => onRoute({ planId, sessionId, exercise: i })}
      onAddExercise={() => onRoute({ planId, sessionId, exercise: "pick" })}
      onDone={() => onRoute({ planId })}
    />
  );
}
