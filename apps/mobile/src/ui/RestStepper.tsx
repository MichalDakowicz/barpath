import { clock, REST_MAX, REST_MIN, stepRest } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { IconButton } from "./IconButton";

/** "Rest − 3:00 +": an exercise's rest between sets, in 15 s steps. */
export function RestStepper({ name, seconds, onChange }: { name: string; seconds: number; onChange: (seconds: number) => void }) {
  const { colors } = useTheme();
  return (
    <View style={s.row}>
      <Text style={[s.label, { color: colors.muted }]}>Rest</Text>
      <IconButton icon="−" label={`Less rest for ${name}`} disabled={seconds <= REST_MIN} onPress={() => onChange(stepRest(seconds, -1))} />
      <Text style={[s.value, { color: colors.fg }]} accessibilityLabel={`Rest ${clock(seconds)}`}>
        {clock(seconds)}
      </Text>
      <IconButton icon="+" label={`More rest for ${name}`} disabled={seconds >= REST_MAX} onPress={() => onChange(stepRest(seconds, 1))} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase" },
  value: { fontFamily: fonts.display, fontSize: 20, minWidth: 46, textAlign: "center", fontVariant: ["tabular-nums"] },
});
