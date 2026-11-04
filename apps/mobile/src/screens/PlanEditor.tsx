import { move, newSession, removeSession, sessionName, toggleDay, updateSession, type Plan } from "@barpath/core";
import { randomUUID } from "expo-crypto";
import { Alert, StyleSheet, TextInput, View } from "react-native";
import { deletePlan, savePlan, setActivePlan, usePlans } from "../lib/plans";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Eyebrow, Section } from "../ui/Bits";
import { Button } from "../ui/Button";
import { DayPicker } from "../ui/DayPicker";
import { Screen } from "../ui/Screen";
import { SessionCard } from "../ui/SessionCard";
import { Body } from "../ui/Type";

/** Edit a plan in place: every change is saved on the device straight away. */
export function PlanEditor({ planId, onDone }: { planId: string; onDone: () => void }) {
  const { colors } = useTheme();
  const plan = usePlans().find((p) => p.id === planId);
  if (!plan) return null;
  const save = (next: Plan) => savePlan(next);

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
        <Eyebrow items={["Plan", plan.active ? "Active" : "Not active", plan.sessions.length === 1 ? "1 session" : `${plan.sessions.length} sessions`]} />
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
        <Body style={s.note}>Sessions go in order. Miss a day and the session waits for the next training day.</Body>
      </Section>

      <Section title="Sessions" hint="in order">
        <View style={s.list}>
          {plan.sessions.map((x, i) => (
            <SessionCard
              key={x.id}
              session={x}
              index={i}
              count={plan.sessions.length}
              onChange={(next) => save(updateSession(plan, x.id, () => next))}
              onMove={(by) => save({ ...plan, sessions: move(plan.sessions, i, by) })}
              onRemove={() => save(removeSession(plan, x.id))}
            />
          ))}
          <Button label="+ Session" onPress={() => save({ ...plan, sessions: [...plan.sessions, newSession(randomUUID(), sessionName(plan))] })} />
        </View>
      </Section>

      <Button label="Delete plan" onPress={() => confirmDelete(plan)} />
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 10, paddingTop: 8 },
  title: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, textTransform: "uppercase", borderBottomWidth: 1.5, paddingVertical: 2 },
  note: { fontSize: 14, lineHeight: 20 },
  list: { gap: 10 },
});
