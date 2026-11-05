import { brights, ink, type Exercise } from "@barpath/core";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useTheme } from "../theme/useTheme";

/** A plate seen face-on, in the lift's colour: a circle with the hole inside. */
export function PlateIcon({ accent, hole, size = 28 }: { accent: Exercise["accent"]; hole: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={10.5} fill={brights[accent]} stroke={ink.outline} strokeWidth={1.5} />
      <Circle cx={12} cy={12} r={3.2} fill={hole} stroke={ink.outline} strokeWidth={1.5} />
    </Svg>
  );
}

/** One plate per lift, each in its own colour; the picked one sits on a dark tilted tile. */
export function LiftPicker({ lifts, value, onPick }: { lifts: Exercise[]; value: string | undefined; onPick: (id: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={s.row} accessibilityRole="radiogroup">
      {lifts.map((e) => {
        const on = e.id === value;
        return (
          <Pressable
            key={e.id}
            accessibilityRole="radio"
            accessibilityLabel={e.name}
            accessibilityState={{ checked: on }}
            onPress={() => onPick(e.id)}
            style={[
              s.tile,
              on
                ? { backgroundColor: colors.fg, borderColor: ink.outline, borderWidth: 2, boxShadow: `0 3px 0 ${ink.outline}`, transform: [{ rotate: "-6deg" }] }
                : { backgroundColor: colors.surface, borderColor: colors.edge },
            ]}
          >
            <PlateIcon accent={e.accent} hole={on ? colors.fg : colors.surface} />
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { width: 48, height: 48, borderRadius: 14, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});
