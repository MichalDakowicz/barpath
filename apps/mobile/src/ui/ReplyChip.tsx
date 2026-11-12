import { snippet } from "@barpath/core";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Body } from "./Type";

/** "Replying to" a message, above the input, with a button to cancel. */
export function ReplyChip({ text, onClose }: { text: string; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[s.chip, { borderColor: colors.edge, backgroundColor: colors.surface }]}>
      <View style={s.text}>
        <Body numberOfLines={2} style={[s.dim, { color: colors.muted }]}>Replying to: {snippet(text)}</Body>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" hitSlop={8} onPress={onClose} style={s.close}>
        <Text style={[s.x, { color: colors.fg }]}>×</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  chip: { flexDirection: "row", alignItems: "center", borderWidth: 2, borderRadius: 12, paddingLeft: 12 },
  text: { flex: 1 },
  dim: { fontSize: 14, lineHeight: 20 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  x: { fontFamily: fonts.bodyBold, fontSize: 24, lineHeight: 28 },
});
