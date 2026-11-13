import { MUSCLE_LABEL, musclesTrained, PERFORMANCE_OPTIONS, PUMP_OPTIONS, WORKLOAD_OPTIONS, type FeedbackMuscle } from "@barpath/core";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLibraryVersion } from "../lib/exercises";
import { saveFeedback, type Answer } from "../lib/feedback";
import { useSets } from "../lib/sets";
import { Eyebrow } from "../ui/Bits";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { LevelRow } from "../ui/LevelRow";
import { Screen } from "../ui/Screen";
import { Body, H2, Title } from "../ui/Type";

/** Right after Finish: a few taps on how the workout felt. Save keeps what was answered; Skip keeps nothing. */
export function PostWorkout({ workoutId, onDone }: { workoutId: string; onDone: () => void }) {
  const sets = useSets();
  const library = useLibraryVersion();
  const muscles = useMemo(() => musclesTrained(sets.filter((x) => x.workoutId === workoutId)), [sets, workoutId, library]);
  const [answers, setAnswers] = useState<Partial<Record<FeedbackMuscle, Answer>>>({});

  const set = (muscle: FeedbackMuscle, patch: Answer) => setAnswers((a) => ({ ...a, [muscle]: { ...a[muscle], ...patch } }));

  return (
    <Screen dense>
      <View style={s.head}>
        <Eyebrow items={["Workout", "Done"]} />
        <Title>How did that feel?</Title>
        <Body>Ten seconds. Answer what you like and skip the rest.</Body>
      </View>

      {muscles.map((m) => (
        <Card key={m}>
          <H2>{MUSCLE_LABEL[m]}</H2>
          <LevelRow label="Pump" subject={MUSCLE_LABEL[m]} options={PUMP_OPTIONS} value={answers[m]?.pump} onChange={(pump) => set(m, { pump })} />
          <LevelRow label="Workload" subject={MUSCLE_LABEL[m]} options={WORKLOAD_OPTIONS} value={answers[m]?.workload} onChange={(workload) => set(m, { workload })} />
        </Card>
      ))}

      <Card>
        <H2>Overall</H2>
        <LevelRow label="Performance" subject="Session" options={PERFORMANCE_OPTIONS} value={answers.overall?.performance} onChange={(performance) => set("overall", { performance })} />
      </Card>

      <View style={s.actions}>
        <Button
          variant="primary"
          big
          label="Save"
          onPress={() => {
            saveFeedback(workoutId, answers);
            onDone();
          }}
        />
        <Button big label="Skip" onPress={onDone} />
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 6 },
  actions: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
});
