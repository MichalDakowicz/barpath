import { EXERCISES, exerciseById, kg, when, type Prefill } from "@barpath/core";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useWorkout } from "../hooks/useWorkout";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Eyebrow, Section } from "../ui/Bits";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Screen } from "../ui/Screen";
import { SetRow } from "../ui/SetRow";
import { Stepper } from "../ui/Stepper";
import { Body, Label, Title } from "../ui/Type";

const RPES = [6, 7, 7.5, 8, 8.5, 9, 9.5, 10];

const SOURCE: Record<Prefill["source"], string> = {
  last: "From last session",
  today: "Same as last set",
  new: "First time: empty bar",
};

/** The set screen: numbers prefilled, one tap logs the set, change only what differs. */
export function Workout({ exerciseId, bar, onExercise }: { exerciseId: string; bar: number; onExercise: (id: string) => void }) {
  const { colors } = useTheme();
  const ex = exerciseById(exerciseId) ?? EXERCISES[0]!;
  const { key, done, last, source, draft, change, log } = useWorkout(ex.id, bar);

  return (
    <Screen>
      <View style={s.head}>
        <Eyebrow items={["Training", `Set ${done.length + 1}`, SOURCE[source]]} />
        <Title>{ex.name}</Title>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipsWrap} contentContainerStyle={s.chips}>
        {EXERCISES.map((e) => (
          <Chip key={e.id} label={e.name} on={e.id === ex.id} onPress={() => onExercise(e.id)} />
        ))}
      </ScrollView>

      <View style={s.entry}>
        <Stepper key={`w:${key}`} label="Weight, kg" value={draft.weight} step={2.5} min={0} max={1000} onChange={(weight) => change({ weight })} />
        <Stepper key={`r:${key}`} label="Reps" value={draft.reps} step={1} min={1} max={100} integer onChange={(reps) => change({ reps })} />
        <View style={s.rpe}>
          <Label>RPE (optional)</Label>
          <View style={s.rpeRow}>
            {RPES.map((r) => (
              <Chip key={r} label={String(r)} on={draft.rpe === r} onPress={() => change({ rpe: draft.rpe === r ? undefined : r })} />
            ))}
          </View>
        </View>
        <Button variant="primary" big label={`Log ${kg(draft.weight)} kg × ${draft.reps}`} onPress={log} />
      </View>

      <Section title="Today" hint={`${done.length} sets`}>
        {done.length === 0 ? (
          <Body>Nothing logged for this lift today.</Body>
        ) : (
          <View>
            {done.map((x) => (
              <SetRow key={x.id} set={x} prs={[]} />
            ))}
          </View>
        )}
      </Section>

      {last.length > 0 && (
        <Section title="Last time" hint={when(last[0]!.at)}>
          <View style={s.last}>
            {last.map((x, i) => (
              <Text key={x.id} style={[s.lastSet, { color: i < done.length ? colors.muted : colors.fg, borderColor: colors.line }]}>
                {kg(x.weight)} × {x.reps}
                {x.rpe !== undefined && <Text style={[s.lastRpe, { color: colors.muted }]}>{`  @${x.rpe}`}</Text>}
              </Text>
            ))}
          </View>
        </Section>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 8, paddingTop: 8 },
  chipsWrap: { marginHorizontal: -16, marginTop: -12 },
  chips: { gap: 8, paddingHorizontal: 16 },
  entry: { gap: 20 },
  rpe: { gap: 8 },
  rpeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  last: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  lastSet: { fontFamily: fonts.displayBlack, fontSize: 22, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6, fontVariant: ["tabular-nums"] },
  lastRpe: { fontFamily: fonts.mono, fontSize: 12 },
});
