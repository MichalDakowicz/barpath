import { brights, ink, radius } from "@barpath/core";
import { Pressable, StyleSheet, Text } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: "default" | "primary" | "dark";
  big?: boolean;
  disabled?: boolean;
}

/** Chunky outlined button with a hard shadow that sinks on press. */
export function Button({ label, onPress, variant = "default", big, disabled }: ButtonProps) {
  const { colors } = useTheme();
  const bg = variant === "primary" ? brights.orange : variant === "dark" ? colors.fg : colors.surface;
  const fg = variant === "primary" ? ink.onBright : variant === "dark" ? colors.bg : colors.fg;
  const border = variant === "default" ? colors.edge : colors.shadow;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.base,
        big && s.big,
        { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.45 : 1 },
        pressed
          ? { transform: [{ translateY: 3 }], boxShadow: `0 1px 0 ${colors.shadow}` }
          : { boxShadow: `0 4px 0 ${colors.shadow}` },
      ]}
    >
      <Text style={[s.text, big && s.bigText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  base: {
    minHeight: 52,
    paddingHorizontal: 22,
    borderWidth: 2,
    borderRadius: radius.button,
    alignItems: "center",
    justifyContent: "center",
  },
  big: { minHeight: 64, paddingHorizontal: 28 },
  text: { fontFamily: fonts.bodyBold, fontSize: 17 },
  bigText: { fontSize: 19 },
});
