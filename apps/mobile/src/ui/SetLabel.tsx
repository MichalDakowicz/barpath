import { brights, setKindInfo, type SetKind } from "@barpath/core";
import { Pressable, StyleSheet, Text } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

/** The set column: "1", "2" or a coloured W / F / D / C. Tap to change the set type. */
export function SetLabel({ label, kind, onPress }: { label: string; kind: SetKind | undefined; onPress: () => void }) {
  const { colors } = useTheme();
  const info = setKindInfo(kind);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${info.name} ${label}, change type`}
      hitSlop={4}
      onPress={onPress}
      style={[s.cell, { backgroundColor: colors.line }]}
    >
      <Text style={[s.text, { color: info.accent ? brights[info.accent] : colors.fg }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  cell: { width: 34, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  text: { fontFamily: fonts.displayBlack, fontSize: 19 },
});
