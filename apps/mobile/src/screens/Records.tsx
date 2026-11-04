import { bestE1rm, daysAgo, e1rmSeries, EXERCISES, exerciseById, kg, kgHalf, PR_LABEL, prTimeline, repMaxes, when } from "@barpath/core";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSets } from "../lib/sets";
import { Empty, Eyebrow, Section } from "../ui/Bits";
import { Chip } from "../ui/Chip";
import { PrList } from "../ui/PrList";
import { RepMaxGrid } from "../ui/RepMaxGrid";
import { Screen } from "../ui/Screen";
import { StatCard } from "../ui/StatCard";
import { TrendChart } from "../ui/Charts";
import { Body, Title } from "../ui/Type";

export function Records({ focus, onFocus }: { focus: string | null; onFocus: (id: string) => void }) {
  const sets = useSets();
  const timeline = prTimeline(sets);
  const logged = EXERCISES.filter((e) => sets.some((s) => s.exerciseId === e.id));
  const current = exerciseById(focus ?? "") ?? logged[0];

  if (!current) {
    return (
      <Screen>
        <Empty>
          <Title>No records yet</Title>
          <Body>Every set you log is checked for a PR the moment you save it.</Body>
        </Empty>
      </Screen>
    );
  }

  const own = sets.filter((s) => s.exerciseId === current.id);
  const reps = repMaxes(own);
  const tested = reps.get(1);
  const prs = timeline.filter((p) => p.set.exerciseId === current.id);
  const prDays = new Set(prs.map((p) => p.set.at.slice(0, 10)));
  const lastPr = prs[prs.length - 1];
  const points = e1rmSeries(own);
  const hot = new Set(prs.filter((p) => p.kind !== "e1rm" && daysAgo(p.set.at) <= 7).map((p) => p.set.reps));

  return (
    <Screen>
      <View style={s.head}>
        <Eyebrow items={["Records", `${prs.length} PRs total`]} />
        <Title>{current.name}</Title>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipsWrap} contentContainerStyle={s.chips}>
        {logged.map((e) => (
          <Chip key={e.id} label={e.name} on={e.id === current.id} onPress={() => onFocus(e.id)} />
        ))}
      </ScrollView>

      <View style={s.stats}>
        <StatCard accent={current.accent} label="Estimated max" value={kgHalf(bestE1rm(own) ?? 0)} meta="From sets of 10 reps or fewer, with RPE" big />
        <View style={s.pair}>
          <StatCard label="Tested 1RM" value={tested === undefined ? "–" : kg(tested)} meta={tested === undefined ? "No single yet" : "Heaviest single"} />
          <StatCard
            label="Latest PR"
            value={lastPr ? kgHalf(lastPr.value) : "–"}
            meta={lastPr ? `${PR_LABEL[lastPr.kind]}, ${when(lastPr.set.at)}` : "None yet"}
            sticker={lastPr && daysAgo(lastPr.set.at) <= 7 ? "Hot!" : undefined}
          />
        </View>
      </View>

      <Section title="Strength trend" hint="orange = new PR">
        {points.length < 2 ? <Body>Not enough data for a chart yet. One more session.</Body> : <TrendChart points={points} prDays={prDays} />}
      </Section>

      <Section title="Rep maxes" hint="best kg for N reps">
        <RepMaxGrid reps={reps} hot={hot} />
      </Section>

      <Section title="Recent PRs" hint={`last ${Math.min(8, prs.length)}`}>
        <PrList prs={prs} />
      </Section>
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 8, paddingTop: 8 },
  chipsWrap: { marginHorizontal: -16, marginTop: -12 },
  chips: { gap: 8, paddingHorizontal: 16 },
  stats: { gap: 12 },
  pair: { flexDirection: "row", gap: 12 },
});
