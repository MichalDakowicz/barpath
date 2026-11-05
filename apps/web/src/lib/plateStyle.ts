import { useSyncExternalStore } from "react";

// Colour of the drawn plates: competition colours or all black. A per-browser look preference.

const KEY = "barpath.blackPlates";
const listeners = new Set<() => void>();

let black = (() => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
})();

export function setBlackPlates(on: boolean) {
  black = on;
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // storage blocked: the choice lasts for this tab
  }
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
