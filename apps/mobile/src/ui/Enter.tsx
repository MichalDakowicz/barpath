import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing } from "react-native";
import { useReduceMotion } from "../lib/useReduceMotion";

/** Fades a row in with a small rise when it has just come in. Rows that were there, and phones that ask for less motion, get none. */
export function Enter({ on, children }: { on: boolean; children: ReactNode }) {
  const still = useReduceMotion() !== false;
  const at = useRef(new Animated.Value(on && !still ? 0 : 1)).current;
  useEffect(() => {
    const run = Animated.timing(at, { toValue: 1, duration: still ? 0 : 220, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [at, still]);
  return <Animated.View style={{ opacity: at, transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>{children}</Animated.View>;
}
