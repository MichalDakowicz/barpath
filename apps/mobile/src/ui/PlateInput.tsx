import { addPlate, kg, loadOf, type PlateStock } from "@barpath/core";
import { StyleSheet, View } from "react-native";
import { Barbell, perSideText } from "./Barbell";
import { Chip } from "./Chip";
import { Label } from "./Type";

/** Tap plates onto one side of the bar; the other side mirrors it. Tap a loaded plate to take it off. */
export function PlateInput({ perSide, stock, bar, onChange }: { perSide: number[]; stock: PlateStock[]; bar: number; onChange: (p: number[]) => void }) {
  return (
    <View style={s.wrap}>
      <Label>Plates per side (optional) · {kg(bar)} kg bar</Label>
      <View style={s.row}>
        {stock.map((p) => (
          <Chip key={p.kg} label={`+${kg(p.kg)}`} on={false} onPress={() => onChange(addPlate(perSide, p.kg))} />
        ))}
      </View>
      {perSide.length > 0 && (
        <>
          <Barbell perSide={perSide} label={`${perSideText(perSide)}, ${kg(loadOf(perSide, bar))} kg`} />
          <View style={s.row}>
            {perSide.map((p, i) => (
              <Chip key={i} label={`${kg(p)} ×`} on onPress={() => onChange(perSide.filter((_, j) => j !== i))} />
            ))}
            <Chip label="Clear" on={false} onPress={() => onChange([])} />
          </View>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
});
