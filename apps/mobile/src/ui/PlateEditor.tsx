import { kg, PLATE_SIZES, setPlateCount, type PlateStock } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { IconButton } from "./IconButton";

/** How many of each plate there are, in pairs: plate math and warm-ups only use these. */
export function PlateEditor({ plates, onChange }: { plates: PlateStock[]; onChange: (plates: PlateStock[]) => void }) {
  const { colors } = useTheme();
  return (
    <View style={s.grid}>
      {PLATE_SIZES.map((size) => {
        const count = plates.find((p) => p.kg === size)?.count ?? 0;
        return (
          <View key={size} style={[s.cell, { borderColor: colors.line, opacity: count ? 1 : 0.6 }]}>
            <Text style={[s.kg, { color: colors.fg }]}>{kg(size)}</Text>
            <IconButton icon="−" label={`Remove a pair of ${kg(size)} kg plates`} disabled={!count} onPress={() => onChange(setPlateCount(plates, size, count - 2))} />
            <Text style={[s.count, { color: colors.fg }]} accessibilityLabel={`${count} plates of ${kg(size)} kg`}>
              ×{count}
            </Text>
            <IconButton icon="+" label={`Add a pair of ${kg(size)} kg plates`} disabled={count >= 40} onPress={() => onChange(setPlateCount(plates, size, count + 2))} />
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cell: { flexBasis: "47%", flexGrow: 1, flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1.5, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 10 },
  kg: { flex: 1, fontFamily: fonts.display, fontSize: 22, fontVariant: ["tabular-nums"] },
  count: { fontFamily: fonts.mono, fontSize: 13, minWidth: 28, textAlign: "center" },
});
