import { stepSleep, SLEEP_MAX_H, SLEEP_MIN_H } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { IconButton } from "./IconButton";
import { Label } from "./Type";

/** "Slept ~ − 6.5 h +": last night's sleep by feel, in half hours; empty until touched. */
export function SleepStepper({ hours, onChange }: { hours: number | undefined; onChange: (hours: number) => void }) {
  const { colors } = useTheme();
  return (
    <View style={s.row}>
      <Label>Slept ~</Label>
      <IconButton icon="−" label="Less sleep" disabled={hours !== undefined && hours <= SLEEP_MIN_H} onPress={() => onChange(stepSleep(hours, -1))} />
      <Text style={[s.value, { color: colors.fg }]} accessibilityLabel={hours === undefined ? "Sleep not set" : `Slept ${hours} hours`}>
        {hours === undefined ? "–" : `${hours} h`}
      </Text>
      <IconButton icon="+" label="More sleep" disabled={hours !== undefined && hours >= SLEEP_MAX_H} onPress={() => onChange(stepSleep(hours, 1))} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  value: { fontFamily: fonts.display, fontSize: 20, minWidth: 52, textAlign: "center", fontVariant: ["tabular-nums"] },
});
