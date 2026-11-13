import type { CoachChange, Plan, Profile } from "@barpath/core";
import { useEffect, useState } from "react";
import { currentAdjustment } from "../lib/adjustment";
import { useFeedback } from "../lib/feedback";
import { useWorkouts } from "../lib/workouts";
import { ChangeCard } from "./ChangeCard";

/** Today: last week's feedback turned into set changes for the active plan, to accept, reject or undo. Needs no AI key. */
export function AdjustmentCard({ plan, profile }: { plan: Plan | undefined; profile: Pick<Profile, "goal" | "experience"> }) {
  const workouts = useWorkouts();
  const feedback = useFeedback();
  const [change, setChange] = useState<CoachChange | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    if (!plan) setChange(null);
    else
      currentAdjustment({ plan, workouts, feedback, profile })
        .then((c) => live && setChange(c))
        .catch(() => live && setChange(null));
    return () => {
      live = false;
    };
  }, [plan, workouts, feedback, profile, round]);

  return change ? <ChangeCard change={change} onDone={() => setRound((n) => n + 1)} /> : null;
}
