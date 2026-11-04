import { addExercise, exerciseById, EXERCISES, move, removeExercise, setsSummary, updateExercise, type PlanSession } from "@barpath/core";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Chip } from "./Chip";
import { ExerciseBlock } from "./ExerciseBlock";
import { IconButton } from "./IconButton";
import { Label } from "./Type";

interface SessionCardProps {
  session: PlanSession;
  index: number;
  count: number;
  onChange: (s: PlanSession) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}

/** One plan session, collapsed to a summary until tapped open. */
export function SessionCard({ session, index, count, onChange, onMove, onRemove }: SessionCardProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(session.exercises.length === 0);
  const [picking, setPicking] = useState(false);
  const summary = session.exercises.length
    ? session.exercises.map((e) => `${exerciseById(e.exerciseId)?.short ?? e.exerciseId} ${setsSummary(e.sets)}`).join(", ")
    : "No exercises yet";

  return (
    <View style={[s.card, { borderColor: colors.edge, backgroundColor: colors.surface }]}>
      <View style={s.top}>
        <Text style={[s.pos, { color: colors.muted }]}>{index + 1}</Text>
        <TextInput
          accessibilityLabel="Session name"
          defaultValue={session.name}
          maxLength={40}
          onEndEditing={(e) => {
            const name = e.nativeEvent.text.trim();
            if (name && name !== session.name) onChange({ ...session, name });
          }}
          style={[s.name, { color: colors.fg }]}
        />
        <IconButton icon="↑" label="Move session up" disabled={index === 0} onPress={() => onMove(-1)} />
        <IconButton icon="↓" label="Move session down" disabled={index === count - 1} onPress={() => onMove(1)} />
        <IconButton icon="✕" label="Remove session" disabled={count === 1} onPress={onRemove} />
      </View>

      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} hitSlop={4}>
        <Label>{open ? "Hide exercises ▴" : `${summary} ▾`}</Label>
      </Pressable>

      {open && (
        <View>
          {session.exercises.map((e, i) => (
            <ExerciseBlock
              key={`${e.exerciseId}-${i}`}
              exercise={e}
              first={i === 0}
              last={i === session.exercises.length - 1}
              onChange={(next) => onChange(updateExercise(session, i, () => next))}
              onMove={(by) => onChange({ ...session, exercises: move(session.exercises, i, by) })}
              onRemove={() => onChange(removeExercise(session, i))}
            />
          ))}
          {picking ? (
            <View style={[s.picker, { borderColor: colors.line }]}>
              <Label>Add exercise</Label>
              <View style={s.chips}>
                {EXERCISES.map((x) => (
                  <Chip
                    key={x.id}
                    label={x.name}
                    on={false}
                    onPress={() => {
                      onChange(addExercise(session, x.id));
                      setPicking(false);
                    }}
                  />
                ))}
              </View>
            </View>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => setPicking(true)} style={[s.addEx, { borderColor: colors.edge }]}>
              <Text style={[s.addText, { color: colors.fg }]}>+ Exercise</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderWidth: 2, borderRadius: 16, padding: 12, gap: 8 },
  top: { flexDirection: "row", alignItems: "center", gap: 6 },
  pos: { fontFamily: fonts.mono, fontSize: 12, width: 18 },
  name: { flex: 1, fontFamily: fonts.display, fontSize: 24, textTransform: "uppercase", paddingVertical: 2 },
  picker: { gap: 8, paddingTop: 10, borderTopWidth: 1.5 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  addEx: { marginTop: 8, minHeight: 44, borderWidth: 1.5, borderStyle: "dashed", borderRadius: 12, alignItems: "center", justifyContent: "center" },
  addText: { fontFamily: fonts.bodySemi, fontSize: 15 },
});
