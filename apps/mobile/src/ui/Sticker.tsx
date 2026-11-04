import { brights, ink, onAccent, radius, type Accent } from "@barpath/core";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { fonts } from "../theme/fonts";

interface StickerProps {
  children: string;
  accent?: Accent;
  style?: StyleProp<ViewStyle>;
  /** Tiny version for marking a row. */
  small?: boolean;
}

/** Small tilted badge ("PR", "NEW"). Black outline in both themes. */
export function Sticker({ children, accent = "yellow", style, small }: StickerProps) {
  return (
    <View style={[s.sticker, small && s.small, { backgroundColor: brights[accent] }, style]}>
      <Text style={[s.stickerText, small && s.smallText, { color: onAccent(accent) }]}>{children}</Text>
    </View>
  );
}

/** The tilted word in a hype headline: "Time to [squat.]". Size follows the headline. */
export function StickerWord({ children, accent = "orange", size }: StickerProps & { size: number }) {
  return (
    <View
      style={[
        s.word,
        {
          backgroundColor: brights[accent],
          borderWidth: Math.max(2, size * 0.035),
          borderRadius: size * 0.14,
          paddingHorizontal: size * 0.18,
          boxShadow: `${size * 0.05}px ${size * 0.06}px 0 ${ink.outline}`,
        },
      ]}
    >
      <Text style={{ fontFamily: fonts.displayBlack, fontSize: size, lineHeight: size * 1.02, color: onAccent(accent), textTransform: "uppercase" }}>
        {children}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  sticker: {
    alignSelf: "flex-start",
    paddingHorizontal: 9,
    paddingTop: 6,
    paddingBottom: 5,
    borderWidth: 2,
    borderColor: ink.outline,
    borderRadius: radius.sticker,
    transform: [{ rotate: "6deg" }],
    boxShadow: `2px 2px 0 ${ink.outline}`,
  },
  stickerText: { fontFamily: fonts.displayBlack, fontSize: 17, lineHeight: 17, textTransform: "uppercase" },
  small: { paddingHorizontal: 4, paddingTop: 2, paddingBottom: 1, borderWidth: 1.5, borderRadius: 5, boxShadow: `1px 1px 0 ${ink.outline}` },
  smallText: { fontSize: 11, lineHeight: 11 },
  word: { alignSelf: "flex-start", borderColor: ink.outline, transform: [{ rotate: "-2.5deg" }] },
});
