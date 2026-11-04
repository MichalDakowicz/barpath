import { WEEKDAYS, type Plan } from "@barpath/core";
import { Pressable, StyleSheet, View } from "react-native";
import { usePlans } from "../lib/plans";
import { useTheme } from "../theme/useTheme";
import { Badge, Empty, Eyebrow } from "../ui/Bits";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { Body, H2, Label, Title } from "../ui/Type";

const days = (p: Plan) => (p.trainingDays.length ? p.trainingDays.map((d) => WEEKDAYS[d - 1]).join(" ") : "Any day");

/** Your plans, the active one first. */
export function Plans({ onOpen, onNew }: { onOpen: (id: string) => void; onNew: () => void }) {
  const { colors } = useTheme();
  const plans = [...usePlans()].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));


  return (
    <Screen>
      <View style={s.head}>
        <Eyebrow items={["Plans", `${plans.length} saved`]} />
        <Title>Your plans</Title>
      </View>

      {plans.length === 0 ? (
        <Empty>
          <H2>No plan yet</H2>
          <Body>Build your week: sessions, exercises and the sets you aim for. Today then tells you what's next.</Body>
        </Empty>
      ) : (
        <View style={s.list}>
          {plans.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              onPress={() => onOpen(p.id)}
              style={[s.card, { borderColor: colors.edge, backgroundColor: colors.surface }]}
            >
              <View style={s.top}>
                <H2 style={s.name} numberOfLines={1}>
                  {p.name}
                </H2>
                {p.active && <Badge>Active</Badge>}
              </View>
              <Label>
                {p.sessions.map((x) => x.name).join(" → ")} · {days(p)}
              </Label>
            </Pressable>
          ))}
        </View>
      )}

      <Button variant="primary" label="New plan" onPress={onNew} />
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 8, paddingTop: 8 },
  list: { gap: 10 },
  card: { borderWidth: 2, borderRadius: 16, padding: 14, gap: 6 },
  top: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { flex: 1 },
});
