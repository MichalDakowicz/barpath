import { bestE1rm, exerciseById, isWorkSet, kg, kgHalf, NOTE_MAX, recentSessions, repMaxes, setKindInfo, when } from "@barpath/core";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { saveNote, useNote } from "../lib/notes";
import { useSets } from "../lib/sets";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { RepMaxGrid } from "./RepMaxGrid";

interface ExercisePeekProps {
  /** Exercise to show; null hides the sheet. */
  exerciseId: string | null;
  workoutId: string;
  onClose: () => void;
}

/** Mid-workout look back: setup note, the last three sessions, e1RM and rep PRs. */
export function ExercisePeek({ exerciseId, workoutId, onClose }: ExercisePeekProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const sets = useSets();
  const note = useNote(exerciseId ?? "");
  const own = exerciseId ? sets.filter((x) => x.exerciseId === exerciseId) : [];
  const sessions = exerciseId ? recentSessions(sets, exerciseId, workoutId) : [];
  const e1 = bestE1rm(own);
  const muted = { color: colors.muted };

  return (
    <Modal visible={exerciseId !== null} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close" style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { backgroundColor: colors.surface, borderColor: colors.edge, paddingBottom: insets.bottom + 16 }]}>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          <View style={s.head}>
            <Text style={[s.name, { color: colors.fg }]} numberOfLines={1}>
              {exerciseId ? (exerciseById(exerciseId)?.name ?? exerciseId) : ""}
            </Text>
            <Text style={[s.e1, { color: colors.fg }]}>{e1 === null ? "No e1RM yet" : `e1RM ${kgHalf(e1)} kg`}</Text>
          </View>

          <Text style={[s.label, muted]}>Setup note</Text>
          <TextInput
            key={exerciseId ?? ""}
            accessibilityLabel="Setup note"
            defaultValue={note}
            maxLength={NOTE_MAX}
            multiline
            placeholder="Seat height, grip, stance…"
            placeholderTextColor={colors.muted}
            // Saved as typed: closing the sheet mid-sentence keeps it.
            onChangeText={(text) => exerciseId && saveNote(exerciseId, text)}
            style={[s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.bg }]}
          />

          <Text style={[s.label, muted]}>Last sessions</Text>
          {sessions.length === 0 && <Text style={[s.line, muted]}>Not done before.</Text>}
          {sessions.map((g) => (
            <View key={g.at} style={[s.session, { borderColor: colors.line }]}>
              <Text style={[s.when, muted]}>{when(g.at)}</Text>
              <Text style={[s.line, { color: colors.fg }]}>
                {g.sets.map((x) => `${setKindInfo(x.kind).letter ?? ""}${kg(x.weight)}×${x.reps}`).join("  ")}
              </Text>
            </View>
          ))}

          <Text style={[s.label, muted]}>Rep PRs</Text>
          <RepMaxGrid reps={repMaxes(own.filter(isWorkSet))} hot={new Set()} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { maxHeight: "85%", borderTopWidth: 2, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  body: { padding: 18, gap: 10 },
  head: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  name: { flex: 1, fontFamily: fonts.display, fontSize: 28, textTransform: "uppercase" },
  e1: { fontFamily: fonts.display, fontSize: 20, fontVariant: ["tabular-nums"] },
  label: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase", marginTop: 6 },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, minHeight: 64, textAlignVertical: "top", fontFamily: fonts.body, fontSize: 15 },
  session: { flexDirection: "row", gap: 12, borderBottomWidth: 1.5, paddingVertical: 8 },
  when: { fontFamily: fonts.mono, fontSize: 12, width: 88 },
  line: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 15, fontVariant: ["tabular-nums"] },
});
