import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

// Asked once for the whole app; nothing moves until the answer is in.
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

/** Whether the phone asks for less motion; null until it has said so. */
export function useReduceMotion(): boolean | null {
  const [value, setValue] = useState(reduced);
  useEffect(() => {
    watchReduceMotion();
    listeners.add(setValue);
    setValue(reduced);
    return () => void listeners.delete(setValue);
  }, []);
  return value;
}
