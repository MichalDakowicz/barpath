import { brights } from "@barpath/core";
import { Pressable, StyleSheet, Text } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

/** A button that is only a word. */
export function TextButton({ label, onPress, disabled, expanded }: { label: string; onPress: () => void; disabled?: boolean; expanded?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled, expanded }} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.base, pressed && { backgroundColor: colors.tint }]}>
      <Text style={[s.text, { color: disabled ? colors.muted : colors.fg, textDecorationColor: disabled ? "transparent" : brights.orange }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  base: { minHeight: 44, minWidth: 44, paddingHorizontal: 10, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  text: { fontFamily: fonts.bodyBold, fontSize: 15, textDecorationLine: "underline" },
});
