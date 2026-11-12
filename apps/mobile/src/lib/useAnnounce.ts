import { useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";

/** Has the screen reader say `text` when it changes to something new (not when the screen opens on it). */
export function useAnnounce(text: string | null) {
  const last = useRef(text);
  useEffect(() => {
    if (text && text !== last.current) AccessibilityInfo.announceForAccessibility(text);
    last.current = text;
  }, [text]);
}
