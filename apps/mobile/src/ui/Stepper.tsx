import { kg } from "@barpath/core";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Label } from "./Type";

interface StepperProps {
  label: string;
  value: number;
  step: number;
  min: number;
  max: number;
  /** Whole numbers only (reps). */
  integer?: boolean;
  onChange: (v: number) => void;
}

/** Big scoreboard number with − / + in thumb reach. Tap the number to type a bigger jump. */
export function Stepper({ label, value, step, min, max, integer, onChange }: StepperProps) {
  const { colors } = useTheme();
  // Text while typing; null shows the value. Lets "102." exist mid-edit.
  const [text, setText] = useState<string | null>(null);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const bump = (d: number) => {
    setText(null);
    onChange(clamp(Math.round((value + d) * 100) / 100));
  };

  function type(t: string) {
    setText(t);
    const v = Number(t.replace(",", "."));
    if (t !== "" && Number.isFinite(v) && v >= min && v <= max && (!integer || Number.isInteger(v))) onChange(v);
  }

  const btn = [s.btn, { borderColor: colors.edge, backgroundColor: colors.surface }];
  const sign = [s.sign, { color: colors.fg }];
  return (
    <View style={s.wrap}>
      <Label>{label}</Label>
      <View style={s.row}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Less ${label}`} onPress={() => bump(-step)} style={btn}>
          <Text style={sign}>−</Text>
        </Pressable>
        <TextInput
          accessibilityLabel={label}
          value={text ?? kg(value)}
          onChangeText={type}
          onBlur={() => setText(null)}
          keyboardType={integer ? "number-pad" : "decimal-pad"}
          selectTextOnFocus
          style={[s.input, { color: colors.fg }]}
        />
        <Pressable accessibilityRole="button" accessibilityLabel={`More ${label}`} onPress={() => bump(step)} style={btn}>
          <Text style={sign}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  btn: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  sign: { fontFamily: fonts.displayBlack, fontSize: 34, lineHeight: 38 },
  input: { flex: 1, fontFamily: fonts.displayBlack, fontSize: 64, lineHeight: 70, textAlign: "center", fontVariant: ["tabular-nums"], padding: 0 },
});
