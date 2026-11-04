import { addSet, exerciseById, removeSet, updateSet, type PlanExercise } from "@barpath/core";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { IconButton } from "./IconButton";
import { NumField } from "./NumField";

interface ExerciseBlockProps {
  exercise: PlanExercise;
  first: boolean;
  last: boolean;
  onChange: (e: PlanExercise) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}

/** One exercise in a plan session: a row per set with reps, optional weight and RIR. */
export function ExerciseBlock({ exercise, first, last, onChange, onMove, onRemove }: ExerciseBlockProps) {
  const { colors } = useTheme();
  const name = exerciseById(exercise.exerciseId)?.name ?? exercise.exerciseId;
  const head = [s.col, { color: colors.muted }];

  return (
    <View style={[s.block, { borderColor: colors.line }]}>
      <View style={s.top}>
        <Text style={[s.name, { color: colors.fg }]} numberOfLines={1}>
          {name}
        </Text>
        <IconButton icon="↑" label={`Move ${name} up`} disabled={first} onPress={() => onMove(-1)} />
        <IconButton icon="↓" label={`Move ${name} down`} disabled={last} onPress={() => onMove(1)} />
        <IconButton icon="✕" label={`Remove ${name}`} onPress={onRemove} />
      </View>

      <View style={s.row}>
        <Text style={[s.num, { color: colors.muted }]}>Set</Text>
        <Text style={head}>Reps</Text>
        <Text style={head}>kg</Text>
        <Text style={head}>RIR</Text>
        <View style={s.spacer} />
      </View>
      {exercise.sets.map((set, i) => (
        <View key={i} style={s.row}>
          <Text style={[s.num, { color: colors.fg }]}>{i + 1}</Text>
          <NumField label={`Set ${i + 1} reps`} value={set.reps} integer min={1} max={100} onChange={(reps) => reps && onChange(updateSet(exercise, i, { reps }))} />
          <NumField label={`Set ${i + 1} weight`} value={set.weight} optional max={1000} placeholder="last" onChange={(weight) => onChange(updateSet(exercise, i, { weight }))} />
          <NumField label={`Set ${i + 1} RIR`} value={set.rir} optional max={10} onChange={(rir) => onChange(updateSet(exercise, i, { rir }))} />
          <IconButton icon="✕" label={`Remove set ${i + 1}`} disabled={exercise.sets.length === 1} onPress={() => onChange(removeSet(exercise, i))} />
        </View>
      ))}
      <Pressable accessibilityRole="button" onPress={() => onChange(addSet(exercise))} hitSlop={6}>
        <Text style={[s.add, { color: colors.fg }]}>+ Set</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  block: { gap: 6, paddingVertical: 10, borderTopWidth: 1.5 },
  top: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  num: { width: 30, fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.5, textTransform: "uppercase", textAlign: "center" },
  col: { flex: 1, fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.5, textTransform: "uppercase", textAlign: "center" },
  spacer: { width: 34 },
  add: { fontFamily: fonts.bodySemi, fontSize: 14, paddingVertical: 4, paddingLeft: 36 },
});
