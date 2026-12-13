import { stepSleep, SLEEP_MAX_H, SLEEP_MIN_H } from "@barpath/core";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { IconButton } from "./IconButton";
import { Label } from "./Type";

interface SleepStepperProps {
  hours: number | undefined;
  /** Undefined when the value is tapped: back to not set. */
  onChange: (hours: number | undefined) => void;
}

/** "Slept ~ − 6.5 h +": last night's sleep by feel, in half hours; empty until touched, and tapping the value clears it. */
export function SleepStepper({ hours, onChange }: SleepStepperProps) {
  const { colors } = useTheme();
  return (
    <View style={s.row}>
      <Label>Slept ~</Label>
      <IconButton icon="−" label="Less sleep" disabled={hours !== undefined && hours <= SLEEP_MIN_H} onPress={() => onChange(stepSleep(hours, -1))} />
      <Pressable accessibilityRole="button" accessibilityLabel={hours === undefined ? "Sleep not set" : `Slept ${hours} hours, tap to clear`} disabled={hours === undefined} hitSlop={6} onPress={() => onChange(undefined)}>
        <Text style={[s.value, { color: colors.fg }]}>{hours === undefined ? "–" : `${hours} h`}</Text>
      </Pressable>
      <IconButton icon="+" label="More sleep" disabled={hours !== undefined && hours >= SLEEP_MAX_H} onPress={() => onChange(stepSleep(hours, 1))} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  value: { fontFamily: fonts.display, fontSize: 20, minWidth: 52, textAlign: "center", fontVariant: ["tabular-nums"] },
});
