import { byDay, dayLabel, daySummary, PR_LABEL, prTimeline, type EffortScale, type StoredSet } from "@barpath/core";
import { FlashList } from "@shopify/flash-list";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSets } from "../lib/sets";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Empty, Eyebrow } from "../ui/Bits";
import { SetRow } from "../ui/SetRow";
import { Body, H2, Title } from "../ui/Type";

type Item = { type: "day"; day: string; summary: string } | { type: "set"; set: StoredSet };

/** Every set, newest day first, as one recycled list: only the rows on screen are rendered. */
export function History({ scale }: { scale: EffortScale }) {
  const { colors } = useTheme();
  const sets = useSets();
  const prsBySet = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of prTimeline(sets)) m.set(p.set.id, [...(m.get(p.set.id) ?? []), PR_LABEL[p.kind]]);
    return m;
  }, [sets]);
  const days = useMemo(() => byDay(sets), [sets]);
  const items = useMemo<Item[]>(() => days.flatMap(([day, list]) => [{ type: "day" as const, day, summary: daySummary(list) }, ...list.map((set) => ({ type: "set" as const, set }))]), [days]);

  return (
    <FlashList
      data={items}
      keyExtractor={(it) => (it.type === "day" ? it.day : it.set.id)}
      getItemType={(it) => it.type}
      contentContainerStyle={s.content}
      ListHeaderComponent={
        <View style={s.head}>
          <Eyebrow items={["History", `${days.length} training days`, `${sets.length} sets`]} />
          <Title>Every set you've logged</Title>
        </View>
      }
      ListEmptyComponent={
        <Empty>
          <H2>No sets yet</H2>
          <Body>Every set you log shows up here.</Body>
        </Empty>
      }
      renderItem={({ item }) =>
        item.type === "day" ? (
          <View style={s.day}>
            <H2 style={s.dayTitle}>{dayLabel(item.day)}</H2>
            <Text style={[s.hint, { color: colors.muted }]}>{item.summary}</Text>
          </View>
        ) : (
          <SetRow set={item.set} prs={prsBySet.get(item.set.id) ?? []} scale={scale} />
        )
      }
    />
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32 },
  head: { gap: 8, paddingTop: 8, paddingBottom: 8 },
  day: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12, paddingTop: 24, paddingBottom: 6 },
  dayTitle: { flexShrink: 1 },
  hint: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase", textAlign: "right", flexShrink: 1 },
});
