import { radius } from "@barpath/core";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Body } from "./Type";

/** A question from the coach with tappable answers. */
export function CoachQuestion({ question, options, onPick }: { question: string; options: string[]; onPick: (answer: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={[s.ask, { borderColor: colors.edge, backgroundColor: colors.surface }]}>
      <Body style={s.question}>{question}</Body>
      <View style={s.tiles}>
        {options.map((o) => (
          <Pressable key={o} accessibilityRole="button" onPress={() => onPick(o)} style={[s.tile, { borderColor: colors.edge, backgroundColor: colors.tint }]}>
            <Text style={[s.tileText, { color: colors.fg }]}>{o}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  ask: { borderWidth: 2, borderRadius: radius.card, padding: 14, gap: 12 },
  question: { fontFamily: fonts.bodySemi },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { minHeight: 52, minWidth: 96, paddingHorizontal: 18, borderWidth: 2, borderRadius: radius.button, alignItems: "center", justifyContent: "center" },
  tileText: { fontFamily: fonts.bodyBold, fontSize: 16 },
});
