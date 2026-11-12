import { Pressable, StyleSheet, Text } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

/** Pill toggle for picking one of a few items (the lift on Records). */
export function Chip({ label, on, onPress, accessibilityLabel }: { label: string; on: boolean; onPress: () => void; accessibilityLabel?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[s.chip, { borderColor: colors.edge, backgroundColor: on ? colors.fg : colors.surface }]}
    >
      <Text style={[s.label, { color: on ? colors.bg : colors.fg }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  chip: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 16, minHeight: 40, justifyContent: "center" },
  label: { fontFamily: fonts.bodySemi, fontSize: 15 },
});
