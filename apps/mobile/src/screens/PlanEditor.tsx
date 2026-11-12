import { exerciseById, move, newSession, sessionName, setsSummary, toggleDay, type Plan, type PlanSession } from "@barpath/core";
import { randomUUID } from "expo-crypto";
import { Alert, StyleSheet, TextInput, View } from "react-native";
import { deletePlan, savePlan, setActivePlan, usePlans } from "../lib/plans";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Empty, Eyebrow, Section } from "../ui/Bits";
import { AddButton } from "../ui/AddButton";
import { CycleSection } from "../ui/CycleSection";
import { Button } from "../ui/Button";
import { DayPicker } from "../ui/DayPicker";
import { IconButton } from "../ui/IconButton";
import { ListRow } from "../ui/ListRow";
import { Screen } from "../ui/Screen";
import { Body } from "../ui/Type";

const outline = (x: PlanSession) =>
  x.exercises.map((e) => `${exerciseById(e.exerciseId)?.short ?? e.exerciseId} ${setsSummary(e.sets)}`).join(", ") || "No exercises yet";

/** A plan's own page: name, training days and its sessions, each opening its own page. */
export function PlanEditor({ planId, onSession, onDone }: { planId: string; onSession: (id: string) => void; onDone: () => void }) {
  const { colors } = useTheme();
  const plan = usePlans().find((p) => p.id === planId);
  if (!plan) return null;
  const save = (next: Plan) => savePlan(next);

  function addSession(p: Plan) {
    const session = newSession(randomUUID(), sessionName(p));
    save({ ...p, sessions: [...p.sessions, session] });
    onSession(session.id);
  }

  function confirmDelete(p: Plan) {
    Alert.alert("Delete plan?", `${p.name} and its sessions. Workouts you've logged stay.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          deletePlan(p.id);
          onDone();
        },
      },
    ]);
  }

  return (
    <Screen>
      <View style={s.head}>
        <Eyebrow items={["Plan", plan.active ? "Active" : "Not active"]} />
        <TextInput
          accessibilityLabel="Plan name"
          defaultValue={plan.name}
          maxLength={80}
          onEndEditing={(e) => {
            const name = e.nativeEvent.text.trim();
            if (name && name !== plan.name) save({ ...plan, name });
          }}
          style={[s.title, { color: colors.fg, borderColor: colors.line }]}
        />
        {!plan.active && <Button variant="primary" label="Train with this plan" onPress={() => setActivePlan(plan.id)} />}
      </View>

      <Section title="Training days" hint={plan.trainingDays.length ? `${plan.trainingDays.length} a week` : "none: sessions loop"}>
        <DayPicker days={plan.trainingDays} onToggle={(d) => save(toggleDay(plan, d))} />
      </Section>

      <Section title="Sessions" hint="in order">
        {plan.sessions.length === 0 ? (
          <Empty>
            <Body>Add the first session, then its exercises.</Body>
          </Empty>
        ) : (
          <View>
            {plan.sessions.map((x, i) => (
              <ListRow
                key={x.id}
                divider={i > 0}
                title={x.name}
                subtitle={outline(x)}
                onPress={() => onSession(x.id)}
                actions={
                  <>
                    <IconButton icon="↑" label={`Move ${x.name} up`} disabled={i === 0} onPress={() => save({ ...plan, sessions: move(plan.sessions, i, -1) })} />
                    <IconButton icon="↓" label={`Move ${x.name} down`} disabled={i === plan.sessions.length - 1} onPress={() => save({ ...plan, sessions: move(plan.sessions, i, 1) })} />
                  </>
                }
              />
            ))}
          </View>
        )}
        <AddButton label="Session" onPress={() => addSession(plan)} />
      </Section>

      <CycleSection plan={plan} />

      <Button label="Delete plan" onPress={() => confirmDelete(plan)} />
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 10, paddingTop: 8 },
  title: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, textTransform: "uppercase", borderBottomWidth: 1.5, paddingVertical: 2 },
});
