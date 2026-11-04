import { Pressable, StyleSheet, Text } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

/** Small round outlined button for row actions: ↑ ↓ ✕. */
export function IconButton({ icon, label, onPress, disabled }: { icon: string; label: string; onPress: () => void; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={[s.btn, { borderColor: colors.line, opacity: disabled ? 0.35 : 1 }]}
    >
      <Text style={[s.icon, { color: colors.muted }]}>{icon}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  icon: { fontFamily: fonts.bodyBold, fontSize: 15 },
});
