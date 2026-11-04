import { exerciseById, removeExercise, updateExercise, updateSession } from "@barpath/core";
import { Alert, StyleSheet, View } from "react-native";
import { savePlan, usePlans } from "../lib/plans";
import { Eyebrow, Section } from "../ui/Bits";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { SetTable } from "../ui/SetTable";
import { Body, Title } from "../ui/Type";

interface ExerciseEditorProps {
  planId: string;
  sessionId: string;
  index: number;
  onDone: () => void;
}

/** One exercise's page in a session: its planned sets. */
export function ExerciseEditor({ planId, sessionId, index, onDone }: ExerciseEditorProps) {
  const plan = usePlans().find((p) => p.id === planId);
  const session = plan?.sessions.find((x) => x.id === sessionId);
  const exercise = session?.exercises[index];
  if (!plan || !session || !exercise) return null;
  const name = exerciseById(exercise.exerciseId)?.name ?? exercise.exerciseId;

  function confirmRemove() {
    Alert.alert("Remove exercise?", `${name} and its sets from ${session!.name}.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => {
          savePlan(updateSession(plan!, sessionId, (x) => removeExercise(x, index)));
          onDone();
        },
      },
    ]);
  }

  return (
    <Screen>
      <View style={s.head}>
        <Eyebrow items={[session.name, `Exercise ${index + 1}`]} />
        <Title>{name}</Title>
      </View>

      <Section title="Sets" hint={`${exercise.sets.length} planned`}>
        <SetTable exercise={exercise} onChange={(next) => savePlan(updateSession(plan, sessionId, (x) => updateExercise(x, index, () => next)))} />
        <Body style={s.note}>Leave kg blank to start from what you lifted last time.</Body>
      </Section>

      <Button label="Remove exercise" onPress={confirmRemove} />
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 8, paddingTop: 8 },
  note: { fontSize: 14, lineHeight: 20 },
});
