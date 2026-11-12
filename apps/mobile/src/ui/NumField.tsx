import { kg } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, TextInput } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

interface NumFieldProps {
  label: string;
  value: number | undefined;
  /** Blank allowed: clearing the field gives undefined. */
  optional?: boolean;
  integer?: boolean;
  min?: number;
  max: number;
  placeholder?: string;
  /** Typed text that is not a valid value reports NaN instead of keeping the last valid one, and stays on screen. */
  strict?: boolean;
  /** Share of the row's width; 1 by default. */
  flex?: number;
  onChange: (v: number | undefined) => void;
}

/** Compact number cell for the plan builder. */
export function NumField({ label, value, optional, integer, strict, min = 0, max, placeholder = "–", flex = 1, onChange }: NumFieldProps) {
  const { colors } = useTheme();
  const [text, setText] = useState<string | null>(null);

  function type(t: string) {
    setText(t);
    if (t.trim() === "") return optional && onChange(undefined);
    const v = Number(t.replace(",", "."));
    if (Number.isFinite(v) && v >= min && v <= max && (!integer || Number.isInteger(v))) onChange(v);
    else if (strict) onChange(NaN);
  }

  return (
    <TextInput
      accessibilityLabel={label}
      value={text ?? (value === undefined ? "" : kg(value))}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      onChangeText={type}
      onBlur={() => !(strict && value !== undefined && Number.isNaN(value)) && setText(null)}
      keyboardType={integer ? "number-pad" : "decimal-pad"}
      selectTextOnFocus
      style={[s.field, { flex, borderColor: colors.edge, color: colors.fg, backgroundColor: colors.surface }]}
    />
  );
}

const s = StyleSheet.create({
  field: {
    minHeight: 40,
    borderWidth: 1.5,
    borderRadius: 10,
    paddingVertical: 4,
    paddingHorizontal: 8,
    textAlign: "center",
    fontFamily: fonts.display,
    fontSize: 20,
    fontVariant: ["tabular-nums"],
  },
});
