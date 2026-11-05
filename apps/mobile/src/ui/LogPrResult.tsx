import type { PrOutcome } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { Card } from "./Card";
import { Sticker } from "./Sticker";
import { Body, Label } from "./Type";

/** After saving a PR entry: what it beat, or that it's the new bar to beat. */
export function LogPrResult({ outcome, text, onAgain, onClose }: { outcome: PrOutcome; text: string; onAgain: () => void; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <Card style={s.card}>
      {outcome.kind === "pr" && <Sticker style={s.sticker}>New PR!</Sticker>}
      <Label>Saved · {text}</Label>
      {outcome.kind === "pr" ? (
        outcome.lines.map((l) => (
          <Text key={l} style={[s.big, { color: colors.fg }]}>
            {l}
          </Text>
        ))
      ) : (
        <Body>{outcome.kind === "baseline" ? "First set at this rep count. That's the bar to beat." : "Not a record this time. Logged anyway."}</Body>
      )}
      <View style={s.buttons}>
        <Button label="Log another" variant="primary" onPress={onAgain} />
        <Button label="Done" onPress={onClose} />
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  card: { gap: 12 },
  sticker: { position: "absolute", top: -12, right: 14 },
  buttons: { flexDirection: "row", gap: 12, flexWrap: "wrap" },
  big: { fontFamily: fonts.displayBlack, fontSize: 28, lineHeight: 32 },
});
