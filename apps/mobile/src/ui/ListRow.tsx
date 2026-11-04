import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

interface ListRowProps {
  title: string;
  subtitle?: string;
  onPress: () => void;
  /** Small actions on the right (move up/down), before the chevron. */
  actions?: ReactNode;
  /** Line above the row; off for the first row, so lines only sit between rows. */
  divider?: boolean;
}

/** A row that opens its own page: plan sessions, exercises, the exercise list. */
export function ListRow({ title, subtitle, onPress, actions, divider = true }: ListRowProps) {
  const { colors } = useTheme();
  return (
    <View style={[s.row, divider && { borderTopWidth: 1.5, borderColor: colors.line }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={s.main}>
        <Text style={[s.title, { color: colors.fg }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle && (
          <Text style={[s.sub, { color: colors.muted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </Pressable>
      {actions}
      <Pressable accessibilityElementsHidden importantForAccessibility="no" onPress={onPress} hitSlop={8}>
        <Text style={[s.chev, { color: colors.muted }]}>›</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 60 },
  main: { flex: 1, paddingVertical: 10, gap: 2 },
  title: { fontFamily: fonts.bodyBold, fontSize: 17 },
  sub: { fontFamily: fonts.body, fontSize: 13.5 },
  chev: { fontFamily: fonts.bodyBold, fontSize: 26, paddingHorizontal: 6 },
});
