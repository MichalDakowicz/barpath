import { onAccent, type Accent, type Point } from "@barpath/core";
import { Pressable, StyleSheet, Text } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Card } from "./Card";
import { Spark } from "./Charts";
import { Sticker } from "./Sticker";
import { Label } from "./Type";

/** A max on the wall: accent tile with the lift, its e1RM, a sparkline and the last PR. */
export function LiftTile(props: { name: string; value: string; accent?: Accent; points: Point[]; meta: string; fresh: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const ink = props.accent ? onAccent(props.accent) : colors.fg;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${props.name} ${props.value} kg, ${props.meta}`} onPress={props.onPress} style={s.press}>
      {({ pressed }) => (
        <Card
          accent={props.accent}
          style={[
            s.card,
            pressed ? { transform: [{ translateY: 3 }], boxShadow: `0 1px 0 ${colors.shadow}` } : { boxShadow: `0 4px 0 ${colors.shadow}` },
          ]}
        >
          {props.fresh && <Sticker style={s.sticker}>New PR!</Sticker>}
          <Label numberOfLines={1} style={props.fresh && s.labelRoom}>
            {props.name}
          </Label>
          <Text style={[s.num, { color: ink }]}>
            {props.value}
            <Text style={s.unit}> kg</Text>
          </Text>
          <Spark points={props.points} color={ink} />
          <Text style={[s.meta, { color: ink }]} numberOfLines={1}>
            {props.meta}
          </Text>
        </Card>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  press: { width: "48%", flexGrow: 1 },
  card: { gap: 6, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 14, minHeight: 168 },
  sticker: { position: "absolute", top: 10, right: 8, zIndex: 1 },
  labelRoom: { maxWidth: "52%" },
  num: { fontFamily: fonts.displayBlack, fontSize: 54, lineHeight: 52, fontVariant: ["tabular-nums"] },
  unit: { fontFamily: fonts.display, fontSize: 20 },
  meta: { fontFamily: fonts.body, fontSize: 13, opacity: 0.85 },
});
