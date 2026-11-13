import { dayLabel, exerciseById, kg, splitSkipped, timeLabel, workoutSummaryText, type EffortScale, type HistoryEntry, type HistoryExercise } from "@barpath/core";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Badge } from "./Bits";
import { SetRow } from "./SetRow";
import { H2 } from "./Type";

type WorkoutItem = Extract<HistoryEntry, { kind: "workout" }>;

const nameOf = (id: string) => exerciseById(id)?.name ?? id;

/** One workout: name, when and how long, a line per logged exercise; tap to open the per-set rows by exercise. */
export function WorkoutEntry({ entry, prsBySet, scale }: { entry: WorkoutItem; prsBySet: Map<string, string[]>; scale: EffortScale }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [withSkipped, setWithSkipped] = useState(false);
  const { logged, skippedOnly } = splitSkipped(entry.exercises);
  const groups: HistoryExercise[] = withSkipped ? entry.exercises : logged;
  return (
    <View style={s.wrap}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${entry.workout.name}, ${open ? "collapse" : "expand"}`} onPress={() => setOpen(!open)} style={s.head}>
        <View style={s.title}>
          <H2 style={s.name}>{entry.workout.name}</H2>
          <Text style={[s.chev, { color: colors.muted }]}>{open ? "▲" : "▼"}</Text>
        </View>
        <Text style={[s.mono, { color: colors.muted }]}>
          {dayLabel(entry.at.slice(0, 10))} · {timeLabel(entry.at)}
        </Text>
        <Text style={[s.mono, { color: colors.muted }]}>{workoutSummaryText(entry.summary)}</Text>
      </Pressable>
      {open ? (
        <>
          {groups.map((ex) => (
            <View key={ex.exerciseId}>
              <Text style={[s.sub, { color: colors.muted }]}>{nameOf(ex.exerciseId)}</Text>
              {(withSkipped ? ex.sets : ex.done).map((set) => (
                <SetRow key={set.id} set={set} prs={prsBySet.get(set.id) ?? []} scale={scale} showName={false} />
              ))}
            </View>
          ))}
          {entry.summary.skipped > 0 && (
            <Pressable accessibilityRole="button" onPress={() => setWithSkipped(!withSkipped)} hitSlop={8} style={s.toggle}>
              <Text style={[s.toggleText, { color: colors.muted }]}>{withSkipped ? "Hide skipped" : `Show ${entry.summary.skipped} skipped`}</Text>
            </Pressable>
          )}
        </>
      ) : (
        <>
          {logged.map((ex) => (
            <View key={ex.exerciseId} style={[s.ex, { borderColor: colors.line }]}>
              <View style={s.exHead}>
                <Text style={[s.exName, { color: colors.fg }]} numberOfLines={1}>
                  {nameOf(ex.exerciseId)}
                </Text>
                {ex.done.some((set) => prsBySet.has(set.id)) && <Badge>PR</Badge>}
              </View>
              <Text style={[s.line, { color: colors.muted }]}>
                {ex.done.map((set, i) => `${i > 0 ? " · " : ""}${kg(set.weight)} × ${set.reps}`).join("")}
                {ex.skipped.length > 0 && ` · ${ex.skipped.length} skipped`}
              </Text>
            </View>
          ))}
          {skippedOnly.length > 0 && (
            <Text style={[s.skippedLine, { color: colors.muted }]} numberOfLines={2}>
              Skipped: {skippedOnly.map(nameOf).join(", ")}
            </Text>
          )}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingTop: 24 },
  head: { gap: 4, paddingBottom: 8 },
  title: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  name: { flexShrink: 1 },
  chev: { fontSize: 12 },
  mono: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase" },
  ex: { paddingVertical: 10, borderBottomWidth: 1.5, gap: 2 },
  exHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  exName: { fontFamily: fonts.bodyBold, fontSize: 15, flexShrink: 1 },
  line: { fontFamily: fonts.body, fontSize: 14, fontVariant: ["tabular-nums"] },
  sub: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase", paddingTop: 12 },
  skippedLine: { fontFamily: fonts.body, fontSize: 13, paddingTop: 10, opacity: 0.8 },
  toggle: { paddingTop: 12, alignSelf: "flex-start" },
  toggleText: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.6, textTransform: "uppercase", textDecorationLine: "underline" },
});
