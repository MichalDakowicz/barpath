import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Body } from "./Type";

/** The exercises of a session with their sets, one line each. */
export function SessionLines({ exercises, note }: { exercises: readonly { name: string; sets: string }[]; note: string | null }) {
  const { colors } = useTheme();
  return (
    <>
      {exercises.map((e, i) => (
        <View key={i} accessible style={[s.exercise, i > 0 && { borderTopWidth: 1, borderColor: colors.line }]}>
          <Body style={s.lift}>{e.name}</Body>
          <Body style={{ color: colors.muted, fontVariant: ["tabular-nums"] }}>{e.sets}</Body>
        </View>
      ))}
      {note && <Text style={[s.note, { color: colors.muted }]}>{note}</Text>}
    </>
  );
}

const s = StyleSheet.create({
  exercise: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 16, paddingVertical: 7 },
  lift: { fontFamily: fonts.bodyBold },
  note: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20, marginTop: 6 },
});
