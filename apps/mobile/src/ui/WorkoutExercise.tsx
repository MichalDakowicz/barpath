import { brights, ink, kg, setName, type EffortScale, type PlateStock } from "@barpath/core";
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import type { Block, Field } from "../hooks/useWorkoutRows";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { AddButton } from "./AddButton";
import { IconButton } from "./IconButton";
import { PlateStrip } from "./PlateStrip";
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
  /** Tap on the load suggestion tile. */
  onHint: () => void;
  onAddRow: () => void;
  onRemove: () => void;
  /** Tap on the set column: opens the set type sheet. */
  onSetType: (row: number) => void;
  /** The user's bar and plates, for the plate strip. */
  load: { bar: number; plates: PlateStock[] };
  /** Setup note for this exercise, shown under its name. */
  note: string;
  onWarmups: () => void;
  /** Tap or long-press the name: last sessions, rep PRs and the note. */
  onPeek: () => void;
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
export function WorkoutExercise(props: WorkoutExerciseProps) {
  const { block, scale, focused, display, onFocus, onLog, onUndo, onHint, onAddRow, onRemove, onSetType, load, note, onWarmups, onPeek } = props;
  const { colors } = useTheme();
  const head = [s.head, { color: colors.muted }];
  // Plates for the row being edited, else the next one to lift.
  const plateRow = block.rows[focused?.field === "weight" ? focused.row : block.done];
  const canWarm = block.barbell && block.done === 0 && !block.rows.some((r) => r.draft.kind === "warmup");

  return (
    <View style={s.block}>
      <View style={s.top}>
        <Pressable accessibilityRole="button" accessibilityHint="Shows your last sessions and setup note" onPress={onPeek} onLongPress={onPeek} style={s.nameBox}>
          <Text style={[s.name, { color: colors.fg }]} numberOfLines={1}>
            {block.name}
          </Text>
          {note !== "" && (
            <Text style={[s.note, { color: colors.muted }]} numberOfLines={2}>
              {note}
            </Text>
          )}
        </Pressable>
        {block.done === 0 && <IconButton icon="✕" label={`Remove ${block.name}`} onPress={onRemove} />}
      </View>

      {block.hint && (
        <Pressable accessibilityRole="button" accessibilityLabel={`Use ${block.hint.weight} kilograms`} onPress={onHint} style={[s.hint, { borderColor: colors.edge, backgroundColor: colors.tint }]}>
          <Text style={[s.hintText, { color: colors.fg }]}>{block.hint.text}</Text>
          <Text style={[s.hintUse, { color: brights.orange }]}>USE {kg(block.hint.weight)} KG</Text>
        </Pressable>
      )}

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
        const skipped = !!r.set?.skipped;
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
              accessibilityLabel={done ? `Undo ${skipped ? "skipped " : ""}set ${r.index + 1}` : `Log set ${r.index + 1}`}
              disabled={!(isNext || isLast)}
              onPress={done ? onUndo : onLog}
              style={[
                s.check,
                s.checkBtn,
                skipped
                  ? { borderColor: colors.line }
                  : done
                  ? { backgroundColor: brights.green, borderColor: ink.outline }
                  : { borderColor: isNext ? colors.fg : colors.line, opacity: isNext ? 1 : 0.4 },
              ]}
            >
              <Text style={[s.tick, { color: skipped ? colors.muted : done ? ink.onBright : colors.fg }]}>{skipped ? "–" : "✓"}</Text>
              {r.prs.length > 0 && (
                <Sticker small style={s.pr}>
                  PR
                </Sticker>
              )}
            </Pressable>
          </View>
        );
      })}

      {block.barbell && plateRow && (
        <PlateStrip label={setName(block.labels[plateRow.index]!, plateRow.draft.kind)} weight={plateRow.draft.weight} bar={load.bar} plates={load.plates} />
      )}

      <View style={s.actions}>
        <AddButton label="Set" onPress={onAddRow} />
        {canWarm && <AddButton label="Warm-ups" onPress={onWarmups} />}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  block: { gap: 4 },
  top: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 34 },
  nameBox: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.display, fontSize: 24, textTransform: "uppercase" },
  note: { fontFamily: fonts.body, fontSize: 13 },
  hint: { gap: 4, borderWidth: 2, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, marginVertical: 4 },
  hintText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19 },
  hintUse: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.6 },
  actions: { flexDirection: "row", gap: 16 },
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
