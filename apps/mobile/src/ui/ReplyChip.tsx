import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Body } from "./Type";

/** "Replying to" a message, above the field, with a button to cancel. */
export function ReplyChip({ text, onClose }: { text: string; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[s.chip, { backgroundColor: colors.tint }]}>
      <Body numberOfLines={1} style={s.text}>
        Replying to: {text}
      </Body>
      <Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" onPress={onClose} style={s.close}>
        <Text style={[s.x, { color: colors.fg }]}>×</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  chip: { flexDirection: "row", alignItems: "center", marginBottom: 4, borderRadius: 14, paddingLeft: 12 },
  text: { flex: 1, fontSize: 14, lineHeight: 20 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  x: { fontFamily: fonts.bodyBold, fontSize: 24, lineHeight: 28 },
});
