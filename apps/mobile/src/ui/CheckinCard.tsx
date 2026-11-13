import { checkinDue, checkinSummary, localDay, sorenessDue, todayCheckin, type Workout } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { checkinDismissedDay, dismissCheckin, saveCheckin, saveSorenessScores, useCheckins, type CheckinAnswers } from "../lib/checkin";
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
  const [dismissedDay, setDismissedDay] = useState(checkinDismissedDay);

  const saved = todayCheckin(checkins, now);
  const pending = sorenessDue(workouts, feedback, now);
  const hide = () => setDismissedDay(dismissCheckin(now));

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
  if (!saved && !checkinDue(checkins, workouts, now, dismissedDay)) {
    if (!pending || dismissedDay === localDay(now)) return null;
    return <SorenessCard muscles={pending.muscles} onSave={(soreness) => saveSorenessScores(soreness, pending.workouts)} onDismiss={hide} />;
  }

  // Asking: the unanswered muscles. Editing today's answers: all of yesterday's.
  const asked = saved ? sorenessDue(workouts, feedback, now, true) : pending;
  return (
    <CheckinForm
      saved={saved}
      trained={asked?.muscles ?? []}
      onSave={(answers: CheckinAnswers) => {
        saveCheckin(answers, asked?.workouts ?? [], now);
        setEditing(false);
      }}
      onClose={() => (saved ? setEditing(false) : hide())}
      closeLabel={saved ? "Close editor" : "Dismiss morning check-in"}
    />
  );
}

const s = StyleSheet.create({
  actions: { flexDirection: "row", paddingTop: 4 },
});
