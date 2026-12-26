import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, StyleSheet, View } from "react-native";
import { useTheme } from "../theme/useTheme";
import { BubbleBox } from "./ChatBubble";
import { Label } from "./Type";

const DOTS = [0, 1, 2];
const STEP_MS = 160;

// Asked once for the whole app; the dots stay still until the answer is in.
let reduced: boolean | null = null;
const listeners = new Set<(v: boolean) => void>();
function setReduced(v: boolean) {
  reduced = v;
  listeners.forEach((f) => f(v));
}
let watching = false;
function watchReduceMotion() {
  if (watching) return;
  watching = true;
  void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
  AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
}

function useReduceMotion(): boolean | null {
  const [value, setValue] = useState(reduced);
  useEffect(() => {
    watchReduceMotion();
    listeners.add(setValue);
    setValue(reduced);
    return () => void listeners.delete(setValue);
  }, []);
  return value;
}

/** The coach is typing or working on `label`: three dots that rise in turn, or sit still when the phone asks for less motion. */
export function TypingDots({ label }: { label?: string }) {
  const { colors } = useTheme();
  const reduce = useReduceMotion();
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
    <BubbleBox role="assistant">
      {label && <Label>{label}…</Label>}
      <View accessible accessibilityLabel={label ?? "Coach is typing"} accessibilityLiveRegion="polite" style={s.row}>
        {DOTS.map((i) => {
          const at = i / 6;
          const dot = reduce !== false
            ? { opacity: 0.6 }
            : {
                opacity: phase.interpolate({ inputRange: [0, at, at + 0.17, at + 0.34, 1], outputRange: [0.35, 0.35, 1, 0.35, 0.35], extrapolate: "clamp" }),
                transform: [{ translateY: phase.interpolate({ inputRange: [0, at, at + 0.17, at + 0.34, 1], outputRange: [0, 0, -4, 0, 0], extrapolate: "clamp" }) }],
              };
          return <Animated.View key={i} style={[s.dot, { backgroundColor: colors.muted }, dot]} />;
        })}
      </View>
    </BubbleBox>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6, height: 24, paddingHorizontal: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
