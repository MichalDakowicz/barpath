import { brights, ink, kg, setKindInfo, timeLabel, type ExerciseNote, type PlateStock } from "@barpath/core";
import { useKeepAwake } from "expo-keep-awake";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Field } from "../hooks/useWorkoutRows";
import type { WorkoutSession } from "../hooks/useWorkoutSession";
import { clearGymNotice, showGymNotice } from "../lib/gymMode";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Eyebrow } from "./Bits";
import { PlateStrip } from "./PlateStrip";
import { Sticker } from "./Sticker";

interface GymViewProps {
  w: WorkoutSession;
  load: { bar: number; plates: PlateStock[] };
  notes: ExerciseNote[];
  /** End of the running rest, epoch ms. */
  restEndsAt: number | null;
  onPeek: (exerciseId: string) => void;
  onFinish: () => void;
}

/** Big ± for one number: thumb-sized, no keypad. */
function Stepper({ value, unit, label, onStep }: { value: string; unit: string; label: string; onStep: (dir: -1 | 1) => void }) {
  const { colors } = useTheme();
  const btn = [s.step, { borderColor: colors.edge, backgroundColor: colors.surface }];
  return (
    <View style={s.stepper}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Less ${label}`} onPress={() => onStep(-1)} style={({ pressed }) => [...btn, pressed && { backgroundColor: colors.line }]}>
        <Text style={[s.stepText, { color: colors.fg }]}>−</Text>
      </Pressable>
      <View style={s.valueBox} accessible accessibilityLabel={`${value} ${unit}`}>
        <Text style={[s.value, { color: colors.fg }]}>{value}</Text>
        <Text style={[s.unit, { color: colors.muted }]}>{unit}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`More ${label}`} onPress={() => onStep(1)} style={({ pressed }) => [...btn, pressed && { backgroundColor: colors.line }]}>
        <Text style={[s.stepText, { color: colors.fg }]}>+</Text>
      </Pressable>
    </View>
  );
}

/** Gym mode: the next set, big enough to read at arm's length and log with one thumb. */
export function GymView({ w, load, notes, restEndsAt, onPeek, onFinish }: GymViewProps) {
  useKeepAwake();
  const { colors } = useTheme();
  const bi = w.blocks.findIndex((b) => b.done < b.rows.length);
  const b = bi >= 0 ? w.blocks[bi] : undefined;
  const row = b?.rows[b.done];
  const work = b ? b.rows.filter((r) => r.draft.kind !== "warmup").length : 0;

  const title = b && row ? `${b.name} · set ${b.labels[row.index]}${row.draft.kind === "warmup" ? " (warm-up)" : ""}` : "All sets logged";
  const body = row ? `${kg(row.draft.weight)} kg × ${row.draft.reps}${restEndsAt ? ` · rest till ${timeLabel(new Date(restEndsAt).toISOString())}` : ""}` : "Finish the workout in Barpath";

  useEffect(() => {
    void showGymNotice(title, body);
  }, [title, body]);
  useEffect(() => clearGymNotice, []);

  if (!b || !row) {
    return (
      <View style={s.root}>
        <Text style={[s.name, { color: colors.fg }]}>All sets logged.</Text>
        <Pressable accessibilityRole="button" onPress={onFinish} style={[s.log, { backgroundColor: brights.green }]}>
          <Text style={s.logText}>Finish workout</Text>
        </Pressable>
      </View>
    );
  }

  const note = notes.find((n) => n.id === b.exerciseId)?.note;
  const kind = setKindInfo(row.draft.kind);
  const nudge = (field: Field) => (dir: -1 | 1) => w.nudge(b, row.index, field, dir);

  return (
    <View style={s.root}>
      <Eyebrow items={[`Exercise ${bi + 1} of ${w.blocks.length}`, `${b.done} of ${b.rows.length} sets done`, `${work} work sets`]} />
      <Pressable accessibilityRole="button" accessibilityHint="Shows your last sessions and setup note" onPress={() => onPeek(b.exerciseId)} onLongPress={() => onPeek(b.exerciseId)}>
        <View style={s.nameRow}>
          <Text style={[s.name, { color: colors.fg }]} numberOfLines={2}>
            {b.name}
          </Text>
          {kind.accent && (
            <Sticker accent={kind.accent} style={s.kind}>
              {kind.name.replace(" set", "")}
            </Sticker>
          )}
        </View>
        {note && <Text style={[s.note, { color: colors.muted }]}>{note}</Text>}
      </Pressable>
      <Text style={[s.prev, { color: colors.muted }]}>Set {b.labels[row.index]} · last time {row.prev ?? "–"}</Text>

      <Stepper value={kg(row.draft.weight)} unit="kg" label="weight" onStep={nudge("weight")} />
      <Stepper value={String(row.draft.reps)} unit="reps" label="reps" onStep={nudge("reps")} />
      {b.barbell && <PlateStrip big label={`Set ${b.labels[row.index]}`} weight={row.draft.weight} bar={load.bar} plates={load.plates} />}

      <View style={s.spacer} />
      {b.done > 0 && (
        <Pressable accessibilityRole="button" onPress={() => w.undo(b)} hitSlop={8} style={s.undo}>
          <Text style={[s.undoText, { color: colors.muted }]}>Undo last set</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel={`Log ${kg(row.draft.weight)} kilos for ${row.draft.reps}`} onPress={() => w.log(b)} style={({ pressed }) => [s.log, { backgroundColor: brights.orange, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
        <Text style={s.logText}>Log set ✓</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 12 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { flexShrink: 1, fontFamily: fonts.displayBlack, fontSize: 44, lineHeight: 46, textTransform: "uppercase" },
  kind: { alignSelf: "center" },
  note: { fontFamily: fonts.body, fontSize: 15, marginTop: 2 },
  prev: { fontFamily: fonts.mono, fontSize: 13, letterSpacing: 0.4, textTransform: "uppercase" },
  stepper: { flexDirection: "row", alignItems: "center", gap: 12 },
  step: { width: 76, height: 76, borderRadius: 20, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  stepText: { fontFamily: fonts.bodyBold, fontSize: 36, lineHeight: 40 },
  valueBox: { flex: 1, flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 6 },
  value: { fontFamily: fonts.displayBlack, fontSize: 68, lineHeight: 72, fontVariant: ["tabular-nums"] },
  unit: { fontFamily: fonts.mono, fontSize: 14, textTransform: "uppercase" },
  spacer: { flex: 1 },
  undo: { alignSelf: "center", paddingVertical: 6 },
  undoText: { fontFamily: fonts.bodySemi, fontSize: 15, textDecorationLine: "underline" },
  log: { height: 96, borderRadius: 24, borderWidth: 2, borderColor: ink.outline, alignItems: "center", justifyContent: "center", boxShadow: `4px 5px 0 ${ink.outline}` },
  logText: { fontFamily: fonts.displayBlack, fontSize: 36, textTransform: "uppercase", color: ink.onBright },
});
