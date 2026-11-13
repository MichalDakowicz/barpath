import { MUSCLE_LABEL, SORENESS_OPTIONS, sorenessDue, type Level, type Muscle, type Workout } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { dismissSoreness, saveSoreness, sorenessDismissed, useFeedback } from "../lib/feedback";
import { Button } from "./Button";
import { Card } from "./Card";
import { IconButton } from "./IconButton";
import { LevelRow } from "./LevelRow";
import { Body, H2 } from "./Type";

/** Today, the day after a workout: how sore each muscle it trained is. Answers feed the weekly set changes. */
export function SorenessCard({ workouts }: { workouts: Workout[] }) {
  const feedback = useFeedback();
  const [answers, setAnswers] = useState<Partial<Record<Muscle, Level>>>({});
  const [hidden, setHidden] = useState<string | null>(null);
  const due = sorenessDue(workouts, feedback);
  if (!due || hidden === due.workout.id || sorenessDismissed(due.workout.id)) return null;

  const id = due.workout.id;
  return (
    <Card>
      <View style={s.head}>
        <H2 style={s.title}>Sore today?</H2>
        <IconButton
          icon="✕"
          label="Dismiss soreness question"
          onPress={() => {
            dismissSoreness(id);
            setHidden(id);
          }}
        />
      </View>
      <Body>How do these feel after yesterday's workout?</Body>
      {due.muscles.map((m) => (
        <LevelRow key={m} label={MUSCLE_LABEL[m]} subject={MUSCLE_LABEL[m]} question="soreness" options={SORENESS_OPTIONS} value={answers[m]} onChange={(v) => setAnswers((a) => ({ ...a, [m]: v }))} />
      ))}
      <View style={s.actions}>
        <Button
          variant="primary"
          label="Save"
          disabled={!due.muscles.some((m) => answers[m] !== undefined)}
          onPress={() => {
            saveSoreness(id, answers);
            setAnswers({});
          }}
        />
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { flexShrink: 1 },
  actions: { flexDirection: "row", paddingTop: 4 },
});
