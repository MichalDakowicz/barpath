import { useSyncExternalStore } from "react";
import { readPref, writePref } from "./db";

// Colour of the drawn plates: competition colours or all black. A per-device look preference.

const KEY = "blackPlates";
const listeners = new Set<() => void>();
let black = readPref(KEY) === "1";

export function setBlackPlates(on: boolean) {
  black = on;
  writePref(KEY, on ? "1" : "0");
  listeners.forEach((l) => l());
}

export function useBlackPlates(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => black,
  );
}
