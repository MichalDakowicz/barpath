import type { Level, LevelOption } from "@barpath/core";
import { StyleSheet, View } from "react-native";
import { Chip } from "./Chip";
import { Label } from "./Type";

interface LevelRowProps {
  /** What is asked, e.g. "Pump"; the subject (a muscle) goes into the chips' accessibility labels. */
  label: string;
  subject: string;
  /** What the chips answer in their accessibility labels; defaults to the label, e.g. "pump". */
  question?: string;
  options: readonly LevelOption[];
  value: Level | undefined;
  onChange: (v: Level | undefined) => void;
}

/** One question with its three answers as chips; tapping the chosen one again clears it. */
export function LevelRow({ label, subject, question, options, value, onChange }: LevelRowProps) {
  return (
    <View style={s.row}>
      <Label>{label}</Label>
      <View style={s.chips}>
        {options.map((o) => (
          <Chip key={o.value} label={o.label} on={value === o.value} accessibilityLabel={`${subject} ${question ?? label.toLowerCase()}: ${o.label}`} onPress={() => onChange(value === o.value ? undefined : o.value)} />
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { gap: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
