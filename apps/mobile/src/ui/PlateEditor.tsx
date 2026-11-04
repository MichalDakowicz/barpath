import { kg, PLATE_SIZES, togglePlate, type PlateStock } from "@barpath/core";
import { StyleSheet, View } from "react-native";
import { Chip } from "./Chip";

/** The plate sizes at your gym: plate math and warm-ups only use these. */
export function PlateEditor({ plates, onChange }: { plates: PlateStock[]; onChange: (plates: PlateStock[]) => void }) {
  return (
    <View style={s.chips}>
      {PLATE_SIZES.map((size) => (
        <Chip key={size} label={`${kg(size)} kg`} on={plates.some((p) => p.kg === size)} onPress={() => onChange(togglePlate(plates, size))} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
