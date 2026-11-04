import type { Accent } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { StickerWord } from "./Sticker";

const SIZE = 64;

/** Hype headline with a sticker word. Only for "go train" moments, never a regular title. */
export function Mega({ lead, word, accent }: { lead: string; word: string; accent?: Accent }) {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={`${lead} ${word}`} style={s.wrap}>
      <Text style={[s.lead, { color: colors.fg }]}>{lead}</Text>
      <StickerWord size={SIZE} accent={accent}>
        {word}
      </StickerWord>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 4 },
  lead: { fontFamily: fonts.displayBlack, fontSize: SIZE, lineHeight: SIZE * 0.95, textTransform: "uppercase" },
});
