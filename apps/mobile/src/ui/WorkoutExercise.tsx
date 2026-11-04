import { brights, ink, type EffortScale } from "@barpath/core";
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import type { Block, Field } from "../hooks/useWorkoutRows";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { AddButton } from "./AddButton";
import { IconButton } from "./IconButton";
import { SetLabel } from "./SetLabel";
import { Sticker } from "./Sticker";

interface WorkoutExerciseProps {
  block: Block;
  scale: EffortScale;
  focused: { row: number; field: Field } | null;
  display: (row: number, field: Field) => string;
  onFocus: (row: number, field: Field, e: GestureResponderEvent) => void;
  onLog: () => void;
  onUndo: () => void;
  onAddRow: () => void;
  onRemove: () => void;
  /** Tap on the set column: opens the set type sheet. */
  onSetType: (row: number) => void;
}

interface CellProps {
  label: string;
  value: string;
  on: boolean;
  done: boolean;
  wide?: boolean;
  onPress: (e: GestureResponderEvent) => void;
}

/** A tappable number in a set row; the keypad edits the focused one. */
function Cell({ label, value, on, done, wide, onPress }: CellProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[s.cell, !wide && s.effort, { borderColor: on ? brights.orange : done ? "transparent" : colors.edge, backgroundColor: on ? colors.bg : "transparent" }]}
    >
      <Text style={[s.value, { color: colors.fg }]}>{value}</Text>
    </Pressable>
  );
}

/** One exercise in a workout: set / previous / kg / reps / effort / ✓, one compact row per set. */
export function WorkoutExercise({ block, scale, focused, display, onFocus, onLog, onUndo, onAddRow, onRemove, onSetType }: WorkoutExerciseProps) {
  const { colors } = useTheme();
  const head = [s.head, { color: colors.muted }];

  return (
    <View style={s.block}>
      <View style={s.top}>
        <Text style={[s.name, { color: colors.fg }]} numberOfLines={1}>
          {block.name}
        </Text>
        {block.done === 0 && <IconButton icon="✕" label={`Remove ${block.name}`} onPress={onRemove} />}
      </View>

      <View style={s.row}>
        <Text style={[...head, s.n]}>Set</Text>
        <Text style={[...head, s.prev]}>Previous</Text>
        <Text style={[...head, s.cellHead]}>kg</Text>
        <Text style={[...head, s.cellHead]}>Reps</Text>
        <Text style={[...head, s.effortHead]}>{scale.toUpperCase()}</Text>
        <View style={s.check} />
      </View>

      {block.rows.map((r) => {
        const done = !!r.set;
        const isNext = r.index === block.done;
        const isLast = r.index === block.done - 1;
        return (
          <View key={r.index} style={[s.row, s.setRow, done && { backgroundColor: colors.line }]}>
            <SetLabel label={block.labels[r.index]!} kind={r.draft.kind} onPress={() => onSetType(r.index)} />
            <Text style={[s.prev, s.prevText, { color: colors.muted }]} numberOfLines={1}>
              {r.prev ?? "–"}
            </Text>
            <Cell
              label={`Set ${r.index + 1} weight`}
              value={display(r.index, "weight")}
              on={focused?.row === r.index && focused.field === "weight"}
              done={done}
              wide
              onPress={(e) => onFocus(r.index, "weight", e)}
            />
            <Cell
              label={`Set ${r.index + 1} reps`}
              value={display(r.index, "reps")}
              on={focused?.row === r.index && focused.field === "reps"}
              done={done}
              wide
              onPress={(e) => onFocus(r.index, "reps", e)}
            />
            <Cell
              label={`Set ${r.index + 1} ${scale.toUpperCase()}`}
              value={display(r.index, "effort")}
              on={focused?.row === r.index && focused.field === "effort"}
              done={done}
              onPress={(e) => onFocus(r.index, "effort", e)}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={done ? `Undo set ${r.index + 1}` : `Log set ${r.index + 1}`}
              disabled={!(isNext || isLast)}
              onPress={done ? onUndo : onLog}
              style={[
                s.check,
                s.checkBtn,
                done
                  ? { backgroundColor: brights.green, borderColor: ink.outline }
                  : { borderColor: isNext ? colors.fg : colors.line, opacity: isNext ? 1 : 0.4 },
              ]}
            >
              <Text style={[s.tick, { color: done ? ink.onBright : colors.fg }]}>✓</Text>
              {r.prs.length > 0 && (
                <Sticker small style={s.pr}>
                  PR
                </Sticker>
              )}
            </Pressable>
          </View>
        );
      })}

      <AddButton label="Set" onPress={onAddRow} />
    </View>
  );
}

const s = StyleSheet.create({
  block: { gap: 4 },
  top: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 34 },
  name: { flex: 1, fontFamily: fonts.display, fontSize: 24, textTransform: "uppercase" },
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4 },
  setRow: { minHeight: 46, borderRadius: 10 },
  head: { fontFamily: fonts.mono, fontSize: 10.5, letterSpacing: 0.5, textTransform: "uppercase" },
  n: { width: 34, textAlign: "center" },
  prev: { flex: 1.3 },
  prevText: { fontFamily: fonts.mono, fontSize: 12 },
  cellHead: { flex: 1, textAlign: "center" },
  effortHead: { flex: 0.8, textAlign: "center" },
  cell: { flex: 1, height: 40, borderWidth: 1.5, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  effort: { flex: 0.8 },
  value: { fontFamily: fonts.display, fontSize: 22, fontVariant: ["tabular-nums"] },
  check: { width: 40 },
  checkBtn: { height: 40, borderWidth: 1.5, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  tick: { fontFamily: fonts.bodyBold, fontSize: 18 },
  pr: { position: "absolute", top: -9, right: -7 },
});
