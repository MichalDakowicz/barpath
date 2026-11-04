import { exerciseById, kg, move, removeSession, setsSummary, updateSession, type PlanExercise, type PlanSession } from "@barpath/core";
import { Alert, StyleSheet, TextInput, View } from "react-native";
import { savePlan, usePlans } from "../lib/plans";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Empty, Eyebrow, Section } from "../ui/Bits";
import { AddButton } from "../ui/AddButton";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { ListRow } from "../ui/ListRow";
import { Screen } from "../ui/Screen";
import { Body } from "../ui/Type";

function detail(e: PlanExercise) {
  const weights = [...new Set(e.sets.flatMap((s) => (s.weight === undefined ? [] : [s.weight])))];
  return [setsSummary(e.sets), weights.length ? `${weights.map(kg).join(" / ")} kg` : null].filter(Boolean).join(" · ");
}

interface SessionEditorProps {
  planId: string;
  sessionId: string;
  onExercise: (index: number) => void;
  onAddExercise: () => void;
  onDone: () => void;
}

/** One session's page: its name and exercises, each opening its own set page. */
export function SessionEditor({ planId, sessionId, onExercise, onAddExercise, onDone }: SessionEditorProps) {
  const { colors } = useTheme();
  const plan = usePlans().find((p) => p.id === planId);
  const session = plan?.sessions.find((x) => x.id === sessionId);
  if (!plan || !session) return null;
  const save = (next: PlanSession) => savePlan(updateSession(plan, session.id, () => next));

  function confirmDelete() {
    Alert.alert("Delete session?", `${session!.name} and its exercises.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          savePlan(removeSession(plan!, session!.id));
          onDone();
        },
      },
    ]);
  }

  return (
    <Screen>
      <View style={s.head}>
        <Eyebrow items={[plan.name, "Session"]} />
        <TextInput
          accessibilityLabel="Session name"
          defaultValue={session.name}
          maxLength={40}
          onEndEditing={(e) => {
            const name = e.nativeEvent.text.trim();
            if (name && name !== session.name) save({ ...session, name });
          }}
          style={[s.title, { color: colors.fg, borderColor: colors.line }]}
        />
      </View>

      <Section title="Exercises" hint="in order">
        {session.exercises.length === 0 ? (
          <Empty>
            <Body>No exercises yet. Add one, then set its reps and weights.</Body>
          </Empty>
        ) : (
          <View>
            {session.exercises.map((e, i) => {
              const name = exerciseById(e.exerciseId)?.name ?? e.exerciseId;
              return (
                <ListRow
                  key={`${e.exerciseId}-${i}`}
                  divider={i > 0}
                  title={name}
                  subtitle={detail(e)}
                  onPress={() => onExercise(i)}
                  actions={
                    <>
                      <IconButton icon="↑" label={`Move ${name} up`} disabled={i === 0} onPress={() => save({ ...session, exercises: move(session.exercises, i, -1) })} />
                      <IconButton icon="↓" label={`Move ${name} down`} disabled={i === session.exercises.length - 1} onPress={() => save({ ...session, exercises: move(session.exercises, i, 1) })} />
                    </>
                  }
                />
              );
            })}
          </View>
        )}
        <AddButton label="Exercise" onPress={onAddExercise} />
      </Section>

      {plan.sessions.length > 1 && <Button label="Delete session" onPress={confirmDelete} />}
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 10, paddingTop: 8 },
  title: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, textTransform: "uppercase", borderBottomWidth: 1.5, paddingVertical: 2 },
});
