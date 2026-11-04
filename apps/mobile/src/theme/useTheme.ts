import { palettes, type Palette, type Scheme } from "@barpath/core";
import { useColorScheme } from "react-native";

/**
 * Current palette. Follows the system; a manual override from Profile goes through
 * Appearance.setColorScheme, which this hook picks up too.
 */
export function useTheme(): { scheme: Scheme; colors: Palette } {
  const scheme: Scheme = useColorScheme() === "dark" ? "dark" : "light";
  return { scheme, colors: palettes[scheme] };
}
