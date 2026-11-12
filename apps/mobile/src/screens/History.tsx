import { dayLabel, doneCount, historyEntries, PR_LABEL, prTimeline, type EffortScale } from "@barpath/core";
import { FlashList } from "@shopify/flash-list";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSets } from "../lib/sets";
import { useWorkouts } from "../lib/workouts";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Empty, Eyebrow } from "../ui/Bits";
import { SetRow } from "../ui/SetRow";
import { Body, H2, Title } from "../ui/Type";
import { WorkoutEntry } from "../ui/WorkoutEntry";

/** Every workout, and every set logged on its own, newest first, as one recycled list. */
export function History({ scale }: { scale: EffortScale }) {
  const { colors } = useTheme();
  const sets = useSets();
  const workouts = useWorkouts();
  const prsBySet = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of prTimeline(sets)) m.set(p.set.id, [...(m.get(p.set.id) ?? []), PR_LABEL[p.kind]]);
    return m;
  }, [sets]);
  const entries = useMemo(() => historyEntries(sets, workouts), [sets, workouts]);
  const count = entries.filter((e) => e.kind === "workout").length;

  return (
    <FlashList
      data={entries}
      keyExtractor={(it) => (it.kind === "workout" ? it.workout.id : it.set.id)}
      getItemType={(it) => it.kind}
      contentContainerStyle={s.content}
      ListHeaderComponent={
        <View style={s.head}>
          <Eyebrow items={["History", `${count} workout${count === 1 ? "" : "s"}`, `${doneCount(sets)} sets`]} />
          <Title>Every workout you've logged</Title>
        </View>
      }
      ListEmptyComponent={
        <Empty>
          <H2>No workouts yet</H2>
          <Body>Every workout and set you log shows up here.</Body>
        </Empty>
      }
      renderItem={({ item }) =>
        item.kind === "workout" ? (
          <WorkoutEntry entry={item} prsBySet={prsBySet} scale={scale} />
        ) : (
          <View style={s.single}>
            <Text style={[s.hint, { color: colors.muted }]}>{dayLabel(item.at.slice(0, 10))}</Text>
            <SetRow set={item.set} prs={prsBySet.get(item.set.id) ?? []} scale={scale} />
          </View>
        )
      }
    />
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32 },
  head: { gap: 8, paddingTop: 8, paddingBottom: 8 },
  single: { paddingTop: 24 },
  hint: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase" },
});
