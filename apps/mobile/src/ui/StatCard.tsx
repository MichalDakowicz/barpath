import { onAccent, type Accent } from "@barpath/core";
import { StyleSheet, Text } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Card } from "./Card";
import { Sticker } from "./Sticker";
import { Label } from "./Type";

/** Card with a label, a kg number and a line under it. `big` is the full-width headline stat. */
export function StatCard(props: { label: string; value: string; meta: string; accent?: Accent; big?: boolean; sticker?: string }) {
  const { colors } = useTheme();
  const ink = props.accent ? onAccent(props.accent) : colors.fg;
  const metaColor = props.accent ? ink : colors.muted;
  return (
    <Card accent={props.accent} style={[s.card, !props.big && s.small]}>
      {props.sticker && <Sticker style={s.sticker}>{props.sticker}</Sticker>}
      <Label numberOfLines={1}>{props.label}</Label>
      <Text style={[s.num, props.big && s.numBig, { color: ink }]} numberOfLines={1} adjustsFontSizeToFit>
        {props.value}
        <Text style={[s.unit, props.big && s.unitBig]}> kg</Text>
      </Text>
      <Text style={[s.meta, { color: metaColor }]} numberOfLines={2}>
        {props.meta}
      </Text>
    </Card>
  );
}

const s = StyleSheet.create({
  card: { gap: 6 },
  small: { flex: 1, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 14 },
  sticker: { position: "absolute", top: 10, right: 8, zIndex: 1 },
  num: { fontFamily: fonts.displayBlack, fontSize: 44, lineHeight: 44, fontVariant: ["tabular-nums"] },
  numBig: { fontSize: 84, lineHeight: 78 },
  unit: { fontFamily: fonts.display, fontSize: 17 },
  unitBig: { fontSize: 28 },
  meta: { fontFamily: fonts.body, fontSize: 13 },
});
