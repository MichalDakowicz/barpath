import { brights, ink, type Option } from "@barpath/core";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Label } from "./Type";

/** Radio group of outlined options; the chosen one goes orange, as on the web. */
export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={s.setting}>
      <Label>{label}</Label>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={s.row}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => onChange(o.value)}
              style={[s.opt, { flexBasis: `${Math.floor(100 / options.length) - 4}%`, borderColor: on ? ink.outline : colors.edge, backgroundColor: on ? brights.orange : "transparent" }]}
            >
              <Text style={[s.optLabel, { color: on ? ink.onBright : colors.fg }]}>{o.label}</Text>
              {o.hint && <Text style={[s.hint, { color: on ? "rgba(17,17,17,0.7)" : colors.muted }]}>{o.hint}</Text>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  setting: { gap: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  opt: { flexGrow: 1, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
  optLabel: { fontFamily: fonts.bodyBold, fontSize: 15 },
  hint: { fontFamily: fonts.body, fontSize: 12.5 },
});
