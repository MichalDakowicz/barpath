import { effortText, exerciseById, setKindInfo, kg, targetText, timeLabel, type EffortScale, type StoredSet } from "@barpath/core";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { removeSet } from "../lib/sets";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Badge } from "./Bits";

function confirmDelete(s: StoredSet) {
  const name = exerciseById(s.exerciseId)?.name ?? s.exerciseId;
  Alert.alert("Delete set?", `${name} ${kg(s.weight)} kg × ${s.reps}. This can't be undone.`, [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => removeSet(s.id) },
  ]);
}

/** One logged set: time, weight × reps, details (exercise name unless `showName` is off), PR badges and a delete button. */
export function SetRow({ set, prs, scale, showName = true }: { set: StoredSet; prs: string[]; scale: EffortScale; showName?: boolean }) {
  const { colors } = useTheme();
  const detail = [showName && (exerciseById(set.exerciseId)?.name ?? set.exerciseId), set.kind && setKindInfo(set.kind).name, set.rpe !== undefined && effortText(set.rpe, scale), set.skipped ? "skipped" : targetText(set, scale)].filter(Boolean).join(" · ");
  return (
    <View style={[s.row, { borderColor: colors.line }]}>
      <Text style={[s.time, { color: colors.muted }]}>{timeLabel(set.at)}</Text>
      <View style={s.main}>
        <Text style={[s.w, { color: set.skipped ? colors.muted : colors.fg }, set.skipped && s.skipped]}>
          {kg(set.weight)} × {set.reps}
        </Text>
        {detail !== "" && (
          <Text style={[s.sub, { color: colors.muted }]} numberOfLines={1}>
            {detail}
          </Text>
        )}
      </View>
      {prs.map((p) => (
        <Badge key={p}>{p}</Badge>
      ))}
      <Pressable accessibilityRole="button" accessibilityLabel="Delete set" hitSlop={10} onPress={() => confirmDelete(set)} style={[s.del, { borderColor: colors.line }]}>
        <Text style={{ color: colors.muted }}>✕</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, borderBottomWidth: 1.5 },
  time: { fontFamily: fonts.mono, fontSize: 12, width: 44 },
  main: { flex: 1, gap: 2 },
  skipped: { textDecorationLine: "line-through" },
  w: { fontFamily: fonts.displayBlack, fontSize: 26, lineHeight: 26, fontVariant: ["tabular-nums"] },
  sub: { fontFamily: fonts.body, fontSize: 13 },
  del: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});
