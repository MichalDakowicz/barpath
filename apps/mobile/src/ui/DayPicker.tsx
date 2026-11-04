import { brights, ink, WEEKDAYS } from "@barpath/core";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

/** Mon–Sun toggles; picked days go orange. */
export function DayPicker({ days, onToggle }: { days: number[]; onToggle: (day: number) => void }) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="toolbar" style={s.row}>
      {WEEKDAYS.map((label, i) => {
        const day = i + 1;
        const on = days.includes(day);
        return (
          <Pressable
            key={label}
            accessibilityRole="checkbox"
            accessibilityLabel={label}
            accessibilityState={{ checked: on }}
            onPress={() => onToggle(day)}
            style={[s.day, { borderColor: on ? ink.outline : colors.edge, backgroundColor: on ? brights.orange : "transparent" }]}
          >
            <Text style={[s.label, { color: on ? ink.onBright : colors.fg }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", gap: 5 },
  day: { flex: 1, minHeight: 44, borderWidth: 1.5, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  label: { fontFamily: fonts.bodySemi, fontSize: 13 },
});
