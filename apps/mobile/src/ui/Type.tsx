import type { ReactNode } from "react";
import { StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { useCardInk } from "./Card";

interface TypeProps {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}

function themed(base: TextStyle, tone: "fg" | "muted" = "fg") {
  return function Themed({ children, style, numberOfLines }: TypeProps) {
    const { colors } = useTheme();
    const cardInk = useCardInk();
    const color = cardInk ?? colors[tone];
    const opacity = cardInk && tone === "muted" ? 0.75 : 1;
    return (
      <Text style={[base, { color, opacity }, style]} numberOfLines={numberOfLines}>
        {children}
      </Text>
    );
  };
}

const s = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 40, lineHeight: 40, textTransform: "uppercase" },
  h2: { fontFamily: fonts.display, fontSize: 30, lineHeight: 31, textTransform: "uppercase" },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.6, textTransform: "uppercase" },
  bigNum: { fontFamily: fonts.displayBlack, fontSize: 64, lineHeight: 58, fontVariant: ["tabular-nums"] },
  hand: { fontFamily: fonts.hand, fontSize: 24, lineHeight: 26 },
});

/** Compact screen title. */
export const Title = themed(s.title);
export const H2 = themed(s.h2);
export const Body = themed(s.body);
export const Label = themed(s.label, "muted");
/** Scoreboard number (weights, reps, e1RM). */
export const BigNum = themed(s.bigNum);
/** Coach notes only. */
export const Hand = themed(s.hand);
