/**
 * Font families embedded at build time by the expo-font plugin (see app.json), so nothing loads
 * at startup. Each weight is its own family: Android ignores fontWeight on custom fonts.
 */
export const fonts = {
  display: "BigShouldersDisplay_800ExtraBold",
  displayBlack: "BigShouldersDisplay_900Black",
  body: "InstrumentSans_500Medium",
  bodyRegular: "InstrumentSans_400Regular",
  bodySemi: "InstrumentSans_600SemiBold",
  bodyBold: "InstrumentSans_700Bold",
  mono: "JetBrainsMono_400Regular",
  monoMedium: "JetBrainsMono_500Medium",
  hand: "Caveat_700Bold",
} as const;
