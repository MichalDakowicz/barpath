import type { Score } from "@barpath/core";
import { StyleSheet, View } from "react-native";
import { Chip } from "./Chip";
import { Label } from "./Type";

const SCORES: Score[] = [1, 2, 3, 4, 5];

interface ScaleRowProps {
  label: string;
  /** What 1 and 5 mean, shown under the chips. */
  ends: readonly [string, string];
  value: Score | undefined;
  onChange: (v: Score | undefined) => void;
}

/** One 1 to 5 question as numbered chips with tiny end labels; tapping the chosen one again clears it. */
export function ScaleRow({ label, ends, value, onChange }: ScaleRowProps) {
  return (
    <View style={s.row}>
      <Label>{label}</Label>
      <View style={s.scale}>
        <View style={s.chips}>
          {SCORES.map((n) => (
            <Chip key={n} label={String(n)} on={value === n} accessibilityLabel={`${label} ${n} of 5, ${n === 1 ? ends[0] : n === 5 ? ends[1] : "in between"}`} onPress={() => onChange(value === n ? undefined : n)} />
          ))}
        </View>
        <View style={s.ends}>
          <Label>{ends[0]}</Label>
          <Label>{ends[1]}</Label>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { gap: 6 },
  scale: { alignSelf: "flex-start", gap: 6 },
  chips: { flexDirection: "row", gap: 8 },
  ends: { flexDirection: "row", justifyContent: "space-between" },
});
