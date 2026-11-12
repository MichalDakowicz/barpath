import { BLOCK_LABEL, blockWeeksRange, cycleWeeks, type CyclePosition, type PlanBlock } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { IconButton } from "./IconButton";

interface CycleStripProps {
  blocks: readonly PlanBlock[];
  at: CyclePosition | null;
  onWeeks: (blockId: string, weeks: number) => void;
}

/** The cycle's blocks in order, each with its week count; the block you are in is marked. */
export function CycleStrip({ blocks, at, onWeeks }: CycleStripProps) {
  const { colors } = useTheme();
  return (
    <View>
      {blocks.map((b, i) => {
        const here = at?.blockIndex === i;
        const range = blockWeeksRange(at, i, b);
        return (
          <View key={b.id} style={[s.row, i > 0 && { borderTopWidth: 1.5, borderColor: colors.line }]}>
            <View style={s.main}>
              <Text style={[s.name, { color: colors.fg }]}>{BLOCK_LABEL[b.kind]}</Text>
              {here && <Text style={[s.here, { color: colors.muted }]}>You are here · week {at.week + 1}</Text>}
            </View>
            <IconButton icon="−" label={`Fewer weeks of ${BLOCK_LABEL[b.kind]}`} disabled={b.weeks <= range.min} onPress={() => onWeeks(b.id, b.weeks - 1)} />
            <Text style={[s.weeks, { color: colors.fg }]}>{b.weeks === 1 ? "1 week" : `${b.weeks} weeks`}</Text>
            <IconButton icon="+" label={`More weeks of ${BLOCK_LABEL[b.kind]}`} disabled={b.weeks >= range.max} onPress={() => onWeeks(b.id, b.weeks + 1)} />
          </View>
        );
      })}
      <Text style={[s.total, { color: colors.muted }]}>{cycleWeeks(blocks)} weeks in all</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 56 },
  main: { flex: 1 },
  name: { fontFamily: fonts.bodySemi, fontSize: 16 },
  here: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase" },
  weeks: { fontFamily: fonts.mono, fontSize: 12, minWidth: 64, textAlign: "center", textTransform: "uppercase" },
  total: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase", paddingTop: 6 },
});
