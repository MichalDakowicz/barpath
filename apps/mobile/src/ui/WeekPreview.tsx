import { exerciseById, setKindInfo, setLabels, type PlanSession, type PlanSet } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

const line = (set: PlanSet, label: string) =>
  `${label}   ${[`${set.weight ? `${set.weight} kg × ` : ""}${set.reps}`, set.rir !== undefined ? `RIR ${set.rir}` : null, setKindInfo(set.kind).letter ? setKindInfo(set.kind).name : null].filter(Boolean).join(" · ")}`;

/** A week's computed sets, read-only: edits go to the template. */
export function WeekPreview({ session }: { session: PlanSession }) {
  const { colors } = useTheme();
  return (
    <View>
      {session.exercises.map((e, i) => {
        const labels = setLabels(e.sets);
        return (
          <View key={`${e.exerciseId}-${i}`} style={[s.exercise, i > 0 && { borderTopWidth: 1.5, borderColor: colors.line }]}>
            <Text style={[s.name, { color: colors.fg }]}>{exerciseById(e.exerciseId)?.name ?? e.exerciseId}</Text>
            {e.sets.map((set, j) => (
              <Text key={j} style={[s.set, { color: colors.muted }]}>
                {line(set, labels[j]!)}
              </Text>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  exercise: { gap: 4, paddingVertical: 14 },
  name: { fontFamily: fonts.display, fontSize: 24, textTransform: "uppercase" },
  set: { fontFamily: fonts.mono, fontSize: 13 },
});
