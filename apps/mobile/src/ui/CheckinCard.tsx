import { checkinDue, checkinSummary, sorenessDue, todayCheckin, type Workout } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { checkinDismissedDay, dismissCheckin, saveCheckin, useCheckins, type CheckinAnswers } from "../lib/checkin";
import { useFeedback } from "../lib/feedback";
import { Button } from "./Button";
import { CheckinForm } from "./CheckinForm";
import { Card } from "./Card";
import { Body, H2 } from "./Type";

/** Today's morning check-in: the full card until it's answered, started on or hidden; then a compact row with Edit. */
export function CheckinCard({ workouts }: { workouts: Workout[] }) {
  const checkins = useCheckins();
  const feedback = useFeedback();
  const [editing, setEditing] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const now = new Date();
  const saved = todayCheckin(checkins, now);
  if (saved && !editing) {
    return (
      <Card>
        <H2>Morning check-in</H2>
        <Body>{checkinSummary(saved)}</Body>
        <View style={s.actions}>
          <Button label="Edit" onPress={() => setEditing(true)} />
        </View>
      </Card>
    );
  }
  if (!saved && (dismissed || !checkinDue(checkins, workouts, now, checkinDismissedDay()))) return null;

  // Yesterday's workout: its unanswered muscles when asking, all of them when editing today's answers.
  const due = sorenessDue(workouts, feedback, now, !!saved);
  const save = (answers: CheckinAnswers) => {
    saveCheckin(answers, due?.workout.id ?? null, now);
    setEditing(false);
  };
  return (
    <CheckinForm
      saved={saved}
      trained={due?.muscles ?? []}
      onSave={save}
      onClose={() => {
        if (saved) setEditing(false);
        else {
          dismissCheckin(now);
          setDismissed(true);
        }
      }}
      closeLabel={saved ? "Close editor" : "Dismiss morning check-in"}
    />
  );
}

const s = StyleSheet.create({
  actions: { flexDirection: "row", paddingTop: 4 },
});
