import type { CoachChange, Plan, Profile } from "@barpath/core";
import { useEffect, useState } from "react";
import { currentAdjustment } from "../lib/adjustment";
import { useLibraryVersion } from "../lib/exercises";
import { useFeedback } from "../lib/feedback";
import { useWorkouts } from "../lib/workouts";
import { ChangeCard } from "./ChangeCard";

/** Today: last week's feedback turned into set changes for the active plan, to accept, reject or undo. Needs no AI key. */
export function AdjustmentCard({ plan, profile }: { plan: Plan | undefined; profile: Pick<Profile, "experience"> }) {
  const workouts = useWorkouts();
  const feedback = useFeedback();
  const [change, setChange] = useState<CoachChange | null>(null);
  // Muscles come from the exercise library; before it loads only the starter lifts are known, so a result would be wrong.
  const library = useLibraryVersion();
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    if (!plan || library === 0) setChange(null);
    else
      currentAdjustment({ plan, workouts, feedback, profile })
        .then((c) => live && setChange(c))
        .catch(() => live && setChange(null));
    return () => {
      live = false;
    };
  }, [plan, workouts, feedback, profile, round, library]);

  return change ? <ChangeCard change={change} onDone={() => setRound((n) => n + 1)} /> : null;
}
