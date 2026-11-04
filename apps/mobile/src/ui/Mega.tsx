import type { Accent } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { StickerWord } from "./Sticker";

/**
 * Hype headline with a sticker word that wraps like inline text: "Time to [squat.]",
 * "Nice. [3 sets] in." Only for "go train" moments, never a regular title.
 */
export function Mega({ lead, word, tail, accent, size = 60 }: { lead: string; word: string; tail?: string; accent?: Accent; size?: number }) {
  const { colors } = useTheme();
  const text = [s.text, { color: colors.fg, fontSize: size, lineHeight: size * 0.95 }];
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={[lead, word, tail].filter(Boolean).join(" ")} style={s.wrap}>
      {lead.split(" ").map((w, i) => (
        <Text key={i} style={text}>
          {w}
        </Text>
      ))}
      <StickerWord size={size} accent={accent}>
        {word}
      </StickerWord>
      {tail && <Text style={text}>{tail}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 6 },
  text: { fontFamily: fonts.displayBlack, textTransform: "uppercase" },
});
