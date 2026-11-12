import { exerciseById } from "@barpath/core";
import { CoachNote } from "./CoachNote";

/** Today, when the session has main lifts with no e1RM yet: how week one finds it. */
export function CalibrationNote({ lifts }: { lifts: string[] }) {
  const names = lifts.map((id) => exerciseById(id)?.name ?? id).join(", ");
  return (
    <CoachNote title="Calibration week">
      No e1RM yet for {names}. Pick a weight you could lift for about 2 more reps, log your effort, and Barpath works out your e1RM from those sets.
    </CoachNote>
  );
}
