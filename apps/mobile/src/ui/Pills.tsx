import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

/** Compact one-of-many filter (period, record type), as on the web. `bare`: no frame of its own, for use inside one. */
export function Pills<T extends string>({ label, options, value, onChange, bare }: { label: string; options: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void; bare?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={bare ? s.bareRow : [s.row, { borderColor: colors.edge, backgroundColor: colors.surface }]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.id)}
            style={bare ? s.barePill : [s.pill, on && { backgroundColor: colors.fg }]}
            hitSlop={bare ? 0 : 4}
          >
            <Text style={bare ? [s.bareText, { color: on ? colors.fg : colors.muted }, on && { backgroundColor: colors.tint }] : [s.text, { color: on ? colors.bg : colors.muted }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignSelf: "flex-start", gap: 2, padding: 3, borderWidth: 1.5, borderRadius: 25 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  bareRow: { flexDirection: "row", flexWrap: "wrap", flexShrink: 1 },
  // The pill is about 32 px high, what you can hit is 44.
  barePill: { minHeight: 44, justifyContent: "center" },
  bareText: { fontFamily: fonts.bodyBold, fontSize: 13.5, lineHeight: 18, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 16, overflow: "hidden" },
  text: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.5, textTransform: "uppercase" },
});
