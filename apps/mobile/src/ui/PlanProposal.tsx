import { brights, ink, planCard, type BlockKind, type NewPlanDraft } from "@barpath/core";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLibraryVersion } from "../lib/exercises";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Body } from "./Type";

const BLOCK_COLOR: Record<BlockKind, string> = { accumulation: brights.blue, intensification: brights.orange, realization: brights.red, test: brights.yellow, deload: brights.green };

/** A whole plan at a glance: when, the cycle, and one training day at a time. */
export function PlanProposal({ draft }: { draft: NewPlanDraft }) {
  const { colors } = useTheme();
  // The names of the exercises can come in after the card.
  const library = useLibraryVersion();
  const plan = useMemo(() => planCard(draft), [draft, library]);
  const [at, setAt] = useState(0);
  // The card keeps the height of the longest day seen, so its buttons don't come up when a shorter one opens.
  const [tallest, setTallest] = useState(0);
  const day = plan.days[at]!;

  return (
    <>
      <View style={s.top}>
        <Body style={{ color: colors.muted }}>{plan.schedule}</Body>
        {plan.weeks > 0 && (
          <View style={s.cycle} accessible accessibilityLabel={`${plan.weeks}-week cycle: ${plan.blocks.map((b) => `${b.label} ${b.weeks} ${b.weeks === 1 ? "week" : "weeks"}`).join(", ")}`}>
            <View style={s.weeks}>
              {plan.blocks.map((b) => (
                <View key={b.id} style={{ flex: b.weeks, height: 10, borderRadius: 3, backgroundColor: BLOCK_COLOR[b.kind] }} />
              ))}
            </View>
            <View style={s.legend}>
              {plan.blocks.map((b) => (
                <View key={b.id} style={s.block}>
                  <View style={[s.dot, { backgroundColor: BLOCK_COLOR[b.kind] }]} />
                  <Text style={[s.blockText, { color: colors.fg }]}>
                    {b.label} {b.weeks} wk
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </View>
      <View style={[s.tabs, { borderColor: colors.edge }]} accessibilityRole="tablist" accessibilityLabel="Training days">
        {plan.days.map((d, i) => (
          <Pressable
            key={d.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: i === at }}
            onPress={() => setAt(i)}
            style={[s.tab, { borderColor: colors.line }, i === at && { backgroundColor: brights.yellow }]}
          >
            <Text style={[s.tabText, { color: i === at ? ink.onBright : colors.muted }]}>{d.tab}</Text>
          </Pressable>
        ))}
      </View>
      <View style={[s.day, { minHeight: tallest }]} onLayout={(e) => setTallest(Math.max(tallest, e.nativeEvent.layout.height))}>
        <Text style={[s.name, { color: colors.fg }]}>{day.name}</Text>
        {day.exercises.map((e, i) => (
          <View key={i} accessible style={[s.exercise, i > 0 && { borderTopWidth: 1, borderColor: colors.line }]}>
            <Body style={s.lift}>{e.name}</Body>
            <Body style={{ color: colors.muted, fontVariant: ["tabular-nums"] }}>{e.sets}</Body>
          </View>
        ))}
        {day.weightNote && <Text style={[s.note, { color: colors.muted }]}>{day.weightNote}</Text>}
      </View>
    </>
  );
}

const s = StyleSheet.create({
  top: { paddingHorizontal: 16, paddingBottom: 14, gap: 10 },
  cycle: { gap: 8 },
  weeks: { flexDirection: "row", gap: 3 },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 2 },
  block: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 2 },
  blockText: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20 },
  // Large text and many days wrap onto a second line.
  tabs: { flexDirection: "row", flexWrap: "wrap", borderTopWidth: 2, borderBottomWidth: 2 },
  tab: { flexGrow: 1, minWidth: 56, minHeight: 46, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", borderRightWidth: 1 },
  tabText: { fontFamily: fonts.display, fontSize: 18, textTransform: "uppercase" },
  day: { paddingHorizontal: 16, paddingTop: 14 },
  name: { fontFamily: fonts.display, fontSize: 20, lineHeight: 23, textTransform: "uppercase", marginBottom: 6 },
  exercise: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 16, paddingVertical: 7 },
  note: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20, marginTop: 6 },
  lift: { fontFamily: fonts.bodyBold },
});
