import { brights, clock, exerciseById, ink, REST_STEP, type RestTimer } from "@barpath/core";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

export const REST_BAR_HEIGHT = 68;

interface RestBarProps {
  timer: RestTimer | null;
  left: number;
  /** Time just ran out: show "Go" for a moment. */
  done: boolean;
  onAdjust: (seconds: number) => void;
  onSkip: () => void;
}

function Key({ label, a11y, onPress }: { label: string; a11y: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={({ pressed }) => [s.key, { borderColor: colors.line, backgroundColor: pressed ? colors.line : colors.bg }]}
    >
      <Text style={[s.keyText, { color: colors.fg }]}>{label}</Text>
    </Pressable>
  );
}

/** Rest countdown docked above the keypad: −15 s, the clock with a draining bar, +15 s, skip. */
export function RestBar({ timer, left, done, onAdjust, onSkip }: RestBarProps) {
  const { colors } = useTheme();

  if (done && !timer) {
    return (
      <View accessibilityLiveRegion="polite" style={[s.bar, s.go]}>
        <Text style={s.goText}>Rest over. Go!</Text>
      </View>
    );
  }
  if (!timer) return null;

  const name = exerciseById(timer.exerciseId)?.name ?? timer.exerciseId;
  return (
    <View style={[s.bar, { backgroundColor: colors.surface, borderColor: colors.edge }]}>
      <Key label={`−${REST_STEP}`} a11y={`${REST_STEP} seconds less rest`} onPress={() => onAdjust(-REST_STEP)} />
      <View style={s.mid} accessible accessibilityLabel={`Rest, ${clock(left)} left`}>
        <View style={s.line}>
          <Text style={[s.clock, { color: colors.fg }]}>{clock(left)}</Text>
          <Text style={[s.label, { color: colors.muted }]} numberOfLines={1}>
            Rest · {name}
          </Text>
        </View>
        <View style={[s.track, { backgroundColor: colors.line }]}>
          <View style={[s.fill, { width: `${Math.min(100, (left / timer.total) * 100)}%` }]} />
        </View>
      </View>
      <Key label={`+${REST_STEP}`} a11y={`${REST_STEP} seconds more rest`} onPress={() => onAdjust(REST_STEP)} />
      <Pressable accessibilityRole="button" accessibilityLabel="Skip rest" onPress={onSkip} hitSlop={6} style={[s.skip, { backgroundColor: colors.fg }]}>
        <Text style={[s.skipText, { color: colors.bg }]}>Skip</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { height: REST_BAR_HEIGHT, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderTopWidth: 2 },
  go: { justifyContent: "center", backgroundColor: brights.green, borderColor: ink.outline },
  goText: { fontFamily: fonts.displayBlack, fontSize: 30, textTransform: "uppercase", color: ink.onBright },
  key: { width: 52, height: 44, borderWidth: 1.5, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  keyText: { fontFamily: fonts.bodyBold, fontSize: 16 },
  mid: { flex: 1, gap: 6 },
  line: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  clock: { fontFamily: fonts.displayBlack, fontSize: 32, lineHeight: 34, fontVariant: ["tabular-nums"] },
  label: { flex: 1, fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.5, textTransform: "uppercase" },
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: brights.orange },
  skip: { height: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center" },
  skipText: { fontFamily: fonts.bodyBold, fontSize: 15 },
});
