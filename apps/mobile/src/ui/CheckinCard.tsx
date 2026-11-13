import { checkinDue, checkinSummary, localDay, scoreFromLevel, sorenessDue, todayCheckin, type Muscle, type Score, type Workout } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { checkinReady, dismissCard, dismissedDay, saveCheckin, saveSorenessScores, useCheckins, type CheckinAnswers, type DismissKind } from "../lib/checkin";
import { useFeedback } from "../lib/feedback";
import { useToday } from "../lib/useToday";
import { Button } from "./Button";
import { Card } from "./Card";
import { CheckinForm } from "./CheckinForm";
import { SorenessCard } from "./SorenessCard";
import { Body, H2 } from "./Type";

/**
 * Today's morning check-in: the full card until it's answered, started on or hidden; then a compact row with Edit.
 * Yesterday's muscles keep being asked about until each has a soreness answer, even after the check-in or a workout today.
 */
export function CheckinCard({ workouts }: { workouts: Workout[] }) {
  const checkins = useCheckins();
  const feedback = useFeedback();
  const now = useToday();
  const [editing, setEditing] = useState(false);
  const [, redraw] = useState(0);

  const saved = todayCheckin(checkins, now);
  const pending = sorenessDue(workouts, feedback, now);
  const hide = (kind: DismissKind) => {
    dismissCard(kind, now);
    redraw((n) => n + 1);
  };
  // Read per render: the account attaches after the first one, and the dismissed day is stored per account.
  if (!checkinReady()) return null;

  if (saved && !editing) {
    return (
      <Card>
        <H2>Morning check-in</H2>
        <Body>{checkinSummary(saved)}</Body>
        {pending && <Body>Still to rate: soreness after yesterday's workout.</Body>}
        <View style={s.actions}>
          <Button label={pending ? "Rate soreness" : "Edit"} onPress={() => setEditing(true)} />
        </View>
      </Card>
    );
  }
  if (!saved && !checkinDue(checkins, workouts, now, dismissedDay("checkin"))) {
    if (!pending || dismissedDay("soreness") === localDay(now)) return null;
    return <SorenessCard muscles={pending.muscles} onSave={(soreness) => saveSorenessScores(soreness, pending.workouts)} onDismiss={() => hide("soreness")} />;
  }

  // Asking: the unanswered muscles. Editing today's answers: all of yesterday's.
  const asked = saved ? sorenessDue(workouts, feedback, now, true) : pending;
  const given: Partial<Record<Muscle, Score>> = {};
  for (const f of feedback) if (saved && f.soreness !== undefined && asked?.workouts.some((w) => w.workout.id === f.workoutId) && f.muscle !== "overall") given[f.muscle] = scoreFromLevel(f.soreness);
  return (
    <CheckinForm
      saved={saved}
      trained={asked?.muscles ?? []}
      given={given}
      onSave={(answers: CheckinAnswers) => {
        saveCheckin(answers, asked?.workouts ?? [], now);
        setEditing(false);
      }}
      onClose={() => (saved ? setEditing(false) : hide("checkin"))}
      closeLabel={saved ? "Close editor" : "Dismiss morning check-in"}
    />
  );
}

const s = StyleSheet.create({
  actions: { flexDirection: "row", paddingTop: 4 },
});
