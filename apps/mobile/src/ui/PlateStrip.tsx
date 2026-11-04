import { brights, ink, kg, onAccent, platesFor, stepLoad, type Accent, type PlateStock } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

// Competition plate colours for the big plates; the small ones stay plain.
const COLOR: Record<number, Accent> = { 25: "red", 20: "blue", 15: "yellow", 10: "green" };

interface PlateStripProps {
  /** "Set 2". */
  label: string;
  weight: number;
  bar: number;
  plates: PlateStock[];
  /** Bigger plates and text, for gym mode. */
  big?: boolean;
}

/** What goes on each side of the bar for a weight, or the nearest weights the plates can make. */
export function PlateStrip({ label, weight, bar, plates, big }: PlateStripProps) {
  const { colors } = useTheme();
  const load = platesFor(weight, bar, plates);
  const head = [s.label, big && s.labelBig, { color: colors.muted }];

  if (!load) {
    const down = stepLoad(weight, -1, bar, plates);
    const up = stepLoad(weight, 1, bar, plates);
    const options = [down, up].filter((w) => w !== weight).map((w) => `${kg(w)}`);
    return (
      <View style={s.row}>
        <Text style={head}>{label}</Text>
        <Text style={[s.warn, big && s.warnBig, { color: colors.fg }]}>
          Can't load {kg(weight)} kg{options.length ? ` · try ${options.join(" or ")}` : ""}
        </Text>
      </View>
    );
  }

  return (
    <View style={s.row} accessible accessibilityLabel={`${label}: ${load.perSide.length ? `${load.perSide.map(kg).join(", ")} kg per side` : "empty bar"}`}>
      <Text style={head}>{label} · per side</Text>
      {load.perSide.length === 0 ? (
        <Text style={[s.warn, big && s.warnBig, { color: colors.fg }]}>Empty bar</Text>
      ) : (
        <View style={s.plates}>
          {load.perSide.map((p, i) => {
            const accent = COLOR[p];
            const h = (big ? 1.5 : 1) * (14 + Math.min(p, 25) * 0.9);
            return (
              <View
                key={i}
                style={[
                  s.plate,
                  { height: h, minWidth: big ? 34 : 24 },
                  accent ? { backgroundColor: brights[accent], borderColor: ink.outline } : { backgroundColor: colors.surface, borderColor: colors.edge },
                ]}
              >
                <Text style={[s.plateText, big && s.plateTextBig, { color: accent ? onAccent(accent) : colors.fg }]}>{kg(p)}</Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, paddingHorizontal: 4, minHeight: 40 },
  label: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.5, textTransform: "uppercase" },
  labelBig: { fontSize: 13 },
  warn: { fontFamily: fonts.bodySemi, fontSize: 13 },
  warnBig: { fontSize: 17 },
  plates: { flexDirection: "row", alignItems: "center", gap: 3 },
  plate: { borderWidth: 1.5, borderRadius: 5, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  plateText: { fontFamily: fonts.display, fontSize: 13 },
  plateTextBig: { fontSize: 18 },
});
