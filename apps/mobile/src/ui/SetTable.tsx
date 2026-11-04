import { addSet, normalNumber, removeSet, setLabels, updateSet, type PlanExercise } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { AddButton } from "./AddButton";
import { NumField } from "./NumField";
import { SetKindSheet } from "./SetKindSheet";
import { SetLabel } from "./SetLabel";

interface SetTableProps {
  exercise: PlanExercise;
  /** "100 × 5" for each set last time this exercise was done. */
  previous: string[];
  onChange: (e: PlanExercise) => void;
}

/** An exercise's planned sets: set type, last time, kg, reps, RIR. Tap the set column for type or remove. */
export function SetTable({ exercise, previous, onChange }: SetTableProps) {
  const { colors } = useTheme();
  const [editing, setEditing] = useState<number | null>(null);
  const labels = setLabels(exercise.sets);
  const head = [s.head, { color: colors.muted }];
  const open = editing === null ? undefined : exercise.sets[editing];

  return (
    <View style={s.table}>
      <View style={s.row}>
        <Text style={[...head, s.setCol]}>Set</Text>
        <Text style={[...head, s.prev]}>Prev</Text>
        <Text style={[...head, s.field]}>kg</Text>
        <Text style={[...head, s.field]}>Reps</Text>
        <Text style={[...head, s.small]}>RIR</Text>
      </View>
      {exercise.sets.map((set, i) => (
        <View key={i} style={s.row}>
          <SetLabel label={labels[i]!} kind={set.kind} onPress={() => setEditing(i)} />
          <Text style={[s.prev, s.prevText, { color: colors.muted, borderColor: colors.line }]} numberOfLines={1}>
            {previous[i] ?? "–"}
          </Text>
          <NumField label={`Set ${i + 1} weight`} value={set.weight} optional max={1000} placeholder="last" onChange={(weight) => onChange(updateSet(exercise, i, { weight }))} />
          <NumField label={`Set ${i + 1} reps`} value={set.reps} integer min={1} max={100} onChange={(reps) => reps && onChange(updateSet(exercise, i, { reps }))} />
          <NumField label={`Set ${i + 1} RIR`} flex={0.8} value={set.rir} optional max={10} onChange={(rir) => onChange(updateSet(exercise, i, { rir }))} />
        </View>
      ))}
      <AddButton label="Set" onPress={() => onChange(addSet(exercise))} />

      <SetKindSheet
        kind={open ? open.kind : null}
        number={editing === null ? "" : String(labels.slice(0, editing).filter((l) => /\d/.test(l)).length + 1)}
        onPick={(kind) => {
          onChange(updateSet(exercise, editing!, { kind }));
          setEditing(null);
        }}
        onRemove={
          exercise.sets.length > 1
            ? () => {
                onChange(removeSet(exercise, editing!));
                setEditing(null);
              }
            : undefined
        }
        onClose={() => setEditing(null)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  table: { gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  head: { fontFamily: fonts.mono, fontSize: 10.5, letterSpacing: 0.5, textTransform: "uppercase", textAlign: "center" },
  setCol: { width: 34 },
  prev: { flex: 1.15 },
  prevText: { fontFamily: fonts.mono, fontSize: 12, textAlign: "center", borderWidth: 1.5, borderRadius: 10, paddingVertical: 10 },
  field: { flex: 1 },
  small: { flex: 0.8 },
});
