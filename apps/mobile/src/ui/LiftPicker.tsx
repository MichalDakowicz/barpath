import { brights, ICON_STROKE, ink, liftIcon, onAccent, PLATE_HOLE, type Exercise } from "@barpath/core";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useTheme } from "../theme/useTheme";

/** The lift's pictogram. Plate and head get an outline in the tile colour so they read where they cross the body. */
export function LiftIcon({ id, ink: color, tile, size = 36 }: { id: string; ink: string; tile: string; size?: number }) {
  const { d, head, plate } = liftIcon(id);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {d ? <Path d={d} fill="none" stroke={color} strokeWidth={ICON_STROKE} strokeLinecap="round" strokeLinejoin="round" /> : null}
      {plate && (
        <>
          <Circle cx={plate.cx} cy={plate.cy} r={plate.r} fill={color} stroke={tile} strokeWidth={1.4} />
          <Circle cx={plate.cx} cy={plate.cy} r={plate.r * PLATE_HOLE} fill={tile} />
        </>
      )}
      {head && <Circle cx={head.cx} cy={head.cy} r={head.r} fill={color} stroke={tile} strokeWidth={1.4} />}
    </Svg>
  );
}

/** One pictogram per lift; the picked one goes to its accent colour on a tilted tile. */
export function LiftPicker({ lifts, value, onPick }: { lifts: Exercise[]; value: string | undefined; onPick: (id: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={s.row} accessibilityRole="radiogroup">
      {lifts.map((e) => {
        const on = e.id === value;
        const tile = on ? brights[e.accent] : colors.surface;
        return (
          <Pressable
            key={e.id}
            accessibilityRole="radio"
            accessibilityLabel={e.name}
            accessibilityState={{ checked: on }}
            onPress={() => onPick(e.id)}
            style={[
              s.tile,
              { backgroundColor: tile },
              on
                ? { borderColor: ink.outline, borderWidth: 2, boxShadow: `0 3px 0 ${ink.outline}`, transform: [{ rotate: "-6deg" }] }
                : { borderColor: colors.edge },
            ]}
          >
            <LiftIcon id={e.id} ink={on ? onAccent(e.accent) : colors.fg} tile={tile} />
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { width: 52, height: 52, borderRadius: 14, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});
