import "expo-sqlite/localStorage/install";
import { useState } from "react";
import { Appearance } from "react-native";

export type ThemeSetting = "system" | "light" | "dark";

const KEY = "barpath.theme";

function load(): ThemeSetting {
  const t = localStorage.getItem(KEY);
  return t === "light" || t === "dark" ? t : "system";
}

function apply(t: ThemeSetting) {
  Appearance.setColorScheme(t === "system" ? "unspecified" : t);
}

/** Apply the saved choice before the first render, so there is no flash of the wrong theme. */
export function applySavedTheme() {
  apply(load());
}

/** The manual theme setting on Profile; useTheme() follows it through Appearance. */
export function useThemeSetting() {
  const [theme, setThemeState] = useState<ThemeSetting>(load);
  function setTheme(t: ThemeSetting) {
    if (t === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
    apply(t);
    setThemeState(t);
  }
  return { theme, setTheme };
}
