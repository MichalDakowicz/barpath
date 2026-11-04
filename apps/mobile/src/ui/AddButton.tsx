import { brights } from "@barpath/core";
import { Pressable, StyleSheet, Text } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

/** Quiet "+ Thing" action under a list: no box, so it doesn't compete with the rows. */
export function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Add ${label.toLowerCase()}`} onPress={onPress} hitSlop={6} style={s.btn}>
      <Text style={[s.plus, { color: brights.orange }]}>+</Text>
      <Text style={[s.label, { color: colors.fg }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, alignSelf: "flex-start", paddingRight: 12 },
  plus: { fontFamily: fonts.bodyBold, fontSize: 24, lineHeight: 26 },
  label: { fontFamily: fonts.bodyBold, fontSize: 17 },
});
