import { brights } from "@barpath/core";
import { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { useReduceMotion } from "../lib/useReduceMotion";
import { useWaited } from "../lib/useWaited";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Body } from "./Type";

const DOTS = [0, 1, 2];
const STEP_MS = 160;

/** The coach is typing or working on `label`: three dots that rise in turn, or sit still when the phone asks for less motion. */
export function TypingDots({ label }: { label: string | null }) {
  const { colors } = useTheme();
  const reduce = useReduceMotion();
  const waited = useWaited();
  const phase = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce !== false) return;
    const loop = Animated.loop(Animated.timing(phase, { toValue: 1, duration: STEP_MS * 6, useNativeDriver: true }));
    loop.start();
    return () => {
      loop.stop();
      phase.setValue(0);
    };
  }, [reduce, phase]);

  return (
    <View style={s.row}>
      {/* Read aloud apart from the seconds, which would be news every second. Without a label it lies over the dots. */}
      <View accessible accessibilityLabel={label ?? "Coach is typing"} accessibilityLiveRegion="polite" style={label ? s.label : StyleSheet.absoluteFill}>
        {label && <Body style={[s.labelText, { color: colors.muted }]}>{label}</Body>}
      </View>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={s.moving}>
        {waited && <Body style={{ color: colors.muted, fontVariant: ["tabular-nums"] }}>{waited}</Body>}
        <View style={s.dots}>
          {DOTS.map((i) => {
            const at = i / 6;
            const dot = reduce !== false
              ? { opacity: 0.6 }
              : {
                  opacity: phase.interpolate({ inputRange: [0, at, at + 0.17, at + 0.34, 1], outputRange: [0.35, 0.35, 1, 0.35, 0.35], extrapolate: "clamp" }),
                  transform: [{ translateY: phase.interpolate({ inputRange: [0, at, at + 0.17, at + 0.34, 1], outputRange: [0, 0, -4, 0, 0], extrapolate: "clamp" }) }],
                };
            return <Animated.View key={i} style={[s.dot, { backgroundColor: brights.blue }, dot]} />;
          })}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 26 },
  label: { flexShrink: 1 },
  labelText: { fontFamily: fonts.bodySemi },
  moving: { flexDirection: "row", alignItems: "center", gap: 10 },
  dots: { flexDirection: "row", gap: 4 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
