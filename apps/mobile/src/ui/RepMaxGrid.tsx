import { brights, ink, kg } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

const REPS = Array.from({ length: 12 }, (_, i) => i + 1);

/** The web's 12-column rep-max table folded into a 4 × 3 grid; fresh PRs are yellow. */
export function RepMaxGrid({ reps, hot }: { reps: Map<number, number>; hot: Set<number> }) {
  const { colors } = useTheme();
  return (
    <View style={[s.grid, { borderColor: colors.edge, backgroundColor: colors.surface }]}>
      {REPS.map((r) => {
        const v = reps.get(r);
        const on = hot.has(r);
        return (
          <View
            key={r}
            accessible
            accessibilityLabel={`${r} reps: ${v === undefined ? "none" : `${kg(v)} kg`}`}
            style={[
              s.cell,
              { borderColor: colors.line, borderRightWidth: r % 4 ? 1.5 : 0, borderBottomWidth: r > 8 ? 0 : 1.5 },
              on && { backgroundColor: brights.yellow },
            ]}
          >
            <Text style={[s.reps, { color: on ? ink.onBright : colors.muted }]}>{r}×</Text>
            <Text style={[s.w, { color: on ? ink.onBright : colors.fg }]}>{v === undefined ? "–" : kg(v)}</Text>
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", borderWidth: 2, borderRadius: 18, overflow: "hidden" },
  cell: { width: "25%", paddingVertical: 10, alignItems: "center", gap: 2 },
  reps: { fontFamily: fonts.mono, fontSize: 11 },
  w: { fontFamily: fonts.displayBlack, fontSize: 22, fontVariant: ["tabular-nums"] },
});
