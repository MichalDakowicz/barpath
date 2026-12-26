import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

/** Messages to send with one tap: openers, a question's answers, suggested replies. */
export function ChatChips({ label, texts, strong, onPick }: { label: string; texts: readonly string[]; strong?: boolean; onPick: (text: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={s.row} accessibilityLabel={label}>
      {texts.map((t) => (
        <Pressable
          key={t}
          accessibilityRole="button"
          onPress={() => onPick(t)}
          style={({ pressed }) => [s.chip, strong && s.strong, { borderColor: colors.edge, backgroundColor: strong || pressed ? colors.tint : colors.surface }]}
        >
          <Text style={[s.text, { color: colors.fg }]}>{t}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, borderWidth: 1.5, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 8, justifyContent: "center" },
  strong: { borderWidth: 2 },
  text: { fontFamily: fonts.bodySemi, fontSize: 15 },
});
