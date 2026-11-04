import { brights, ink, radius } from "@barpath/core";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Body } from "./Type";

/** Coach's note: tinted box, "C" avatar, Caveat headline (blue, yellow in dark mode). */
export function CoachNote({ title, children }: { title: string; children: ReactNode }) {
  const { scheme, colors } = useTheme();
  return (
    <View accessibilityLabel="Coach" style={[s.note, { backgroundColor: colors.tint, borderColor: colors.edge }]}>
      <View style={[s.avatar, { borderColor: colors.edge }]}>
        <Text style={s.initial}>C</Text>
      </View>
      <View style={s.body}>
        <Text style={[s.hand, { color: scheme === "dark" ? brights.yellow : brights.blue }]}>{title}</Text>
        <Body>{children}</Body>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  note: { flexDirection: "row", gap: 14, borderWidth: 2, borderRadius: radius.card, padding: 16, alignItems: "flex-start" },
  avatar: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, backgroundColor: brights.blue, alignItems: "center", justifyContent: "center" },
  initial: { fontFamily: fonts.displayBlack, fontSize: 20, color: ink.onDeep },
  body: { flex: 1, gap: 8 },
  hand: { fontFamily: fonts.hand, fontSize: 24, lineHeight: 26, transform: [{ rotate: "-3deg" }], alignSelf: "flex-start" },
});
