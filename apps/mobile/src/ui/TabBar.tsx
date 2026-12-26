import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

export interface Tab<T extends string> {
  key: T;
  label: string;
}

/** Bottom nav in thumb reach, styled like the web nav: the active page is a solid pill. */
export function TabBar<T extends string>({ tabs, active, onChange }: { tabs: Tab<T>[]; active: T | null; onChange: (t: T) => void }) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="tablist" style={[s.bar, { backgroundColor: colors.bg }]}>
      {tabs.map((t) => {
        const on = t.key === active;
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(t.key)}
            style={[s.tab, on && { backgroundColor: colors.fg }]}
          >
            {/* Five labels share the width: more than this and they are cut off. */}
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[s.label, { color: on ? colors.bg : colors.fg }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row", gap: 4, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
  tab: { flex: 1, minHeight: 48, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  label: { fontFamily: fonts.bodySemi, fontSize: 14 },
});
