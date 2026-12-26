import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

/** Compact one-of-many filter (period, record type), as on the web. */
export function Pills<T extends string>({ label, options, value, onChange, tall }: { label: string; options: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void; tall?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[s.row, { borderColor: colors.edge, backgroundColor: colors.surface }]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.id)}
            style={[s.pill, tall && s.tall, on && { backgroundColor: colors.fg }]}
            hitSlop={4}
          >
            <Text style={[s.text, { color: on ? colors.bg : colors.muted }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignSelf: "flex-start", gap: 2, padding: 3, borderWidth: 1.5, borderRadius: 25 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  // A 44 px touch target.
  tall: { minHeight: 44, justifyContent: "center" },
  text: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.5, textTransform: "uppercase" },
});
