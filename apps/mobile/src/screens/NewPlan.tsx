import { newPlan, toggleDay } from "@barpath/core";
import { randomUUID } from "expo-crypto";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { savePlan, usePlans } from "../lib/plans";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Eyebrow, Section } from "../ui/Bits";
import { Button } from "../ui/Button";
import { DayPicker } from "../ui/DayPicker";
import { Screen } from "../ui/Screen";
import { Body, Title } from "../ui/Type";

/** Name the plan and pick training days; sessions are added on the plan's own page. */
export function NewPlan({ onCreated }: { onCreated: (id: string) => void }) {
  const { colors } = useTheme();
  const first = usePlans().length === 0;
  const [draft, setDraft] = useState(() => ({ ...newPlan(randomUUID(), randomUUID(), new Date().toISOString()), name: "" }));

  function create() {
    savePlan({ ...draft, name: draft.name.trim() || "My plan", active: first });
    onCreated(draft.id);
  }

  return (
    <Screen>
      <View style={s.head}>
        <Eyebrow items={["Plans", "New"]} />
        <Title>New plan</Title>
      </View>

      <Section title="Name">
        <TextInput
          accessibilityLabel="Plan name"
          value={draft.name}
          onChangeText={(name) => setDraft({ ...draft, name })}
          placeholder="Push pull legs"
          placeholderTextColor={colors.muted}
          maxLength={80}
          autoFocus
          style={[s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.surface }]}
        />
      </Section>

      <Section title="Training days" hint={draft.trainingDays.length ? `${draft.trainingDays.length} a week` : "optional"}>
        <DayPicker days={draft.trainingDays} onToggle={(d) => setDraft(toggleDay(draft, d))} />
        <Body style={s.note}>No days picked: the sessions just loop, one per workout.</Body>
      </Section>

      <Button variant="primary" big label="Create plan" onPress={create} />
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 8, paddingTop: 8 },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, fontFamily: fonts.bodySemi, fontSize: 17 },
  note: { fontSize: 14, lineHeight: 20 },
});
