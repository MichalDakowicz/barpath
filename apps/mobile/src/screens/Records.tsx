import { bestE1rm, bySet, daysAgo, e1rmSeries, EXERCISES, kg, liftsIn, PERIODS, pointsIn, kgHalf, PR_LABEL, prTimeline, repMaxes, when, type Period, type Profile, type StoredSet } from "@barpath/core";
import { useRef, useState } from "react";
import { StyleSheet, View, type ScrollViewInstance } from "react-native";
import { useSets } from "../lib/sets";
import { Empty, Eyebrow, Section } from "../ui/Bits";
import { Button } from "../ui/Button";
import { LiftPicker } from "../ui/LiftPicker";
import { LogPr } from "../ui/LogPr";
import { PrAttempt } from "../ui/PrAttempt";
import { PrList } from "../ui/PrList";
import { RepMaxGrid } from "../ui/RepMaxGrid";
import { Screen } from "../ui/Screen";
import { StatCard } from "../ui/StatCard";
import { TopBarbell } from "../ui/TopBarbell";
import { Pills } from "../ui/Pills";
import { TREND_BOX, TrendChart } from "../ui/TrendChart";
import { WhenVisible } from "../ui/WhenVisible";
import { Body, Title } from "../ui/Type";

interface RecordsProps {
  focus: string | null;
  onFocus: (id: string) => void;
  onFeed: (id: string) => void;
  profile: Profile;
}

export function Records({ focus, onFocus, onFeed, profile }: RecordsProps) {
  const sets = useSets();
  /** "new" logs a PR; a set means editing it. */
  const [form, setForm] = useState<"new" | StoredSet | null>(null);
  const [period, setPeriod] = useState<Period>("6m");
  const page = useRef<ScrollViewInstance>(null);
  const timeline = prTimeline(sets);
  const logged = liftsIn(sets);
  const current = logged.find((e) => e.id === focus) ?? logged[0];

  // Same slot in both layouts, so the result survives the switch from the empty state.
  const logForm = form ? (
    <LogPr
      key={form === "new" ? "new" : form.id}
      lift={current?.id ?? EXERCISES[0]!.id}
      profile={profile}
      editing={form === "new" ? undefined : form}
      onSaved={onFocus}
      onClose={() => setForm(null)}
    />
  ) : null;
  const logButton = form ? null : <Button label="Log a PR" variant="primary" onPress={() => setForm("new")} />;
  const edit = (set: StoredSet) => {
    setForm(set);
    page.current?.scrollTo({ y: 0, animated: true });
  };

  if (!current) {
    return (
      <Screen>
        <Empty>
          <Title>No records yet</Title>
          <Body>Every set you log is checked for a PR the moment you save it. Got a max from before? Log it here.</Body>
          {logButton}
        </Empty>
        {logForm}
      </Screen>
    );
  }

  const own = sets.filter((s) => s.exerciseId === current.id);
  const reps = repMaxes(own);
  const tested = reps.get(1);
  const prs = timeline.filter((p) => p.set.exerciseId === current.id);
  const prDays = new Set(prs.map((p) => p.set.at.slice(0, 10)));
  const groups = bySet(prs);
  const lastGroup = groups[groups.length - 1];
  const lastPr = lastGroup && { set: lastGroup.set, ...lastGroup.hits[0]! };
  const points = pointsIn(e1rmSeries(own), period);
  const hot = new Set(prs.filter((p) => p.kind !== "e1rm" && daysAgo(p.set.at) <= 7).map((p) => p.set.reps));

  return (
    <Screen ref={page}>
      <View style={s.head}>
        <Eyebrow items={["Records", `${groups.length} PR${groups.length === 1 ? "" : "s"} total`]} />
        <View style={s.titleRow}>
          <Title>{current.name}</Title>
          {logButton}
        </View>
      </View>
      {logForm}

      <LiftPicker lifts={logged} value={current.id} onPick={onFocus} />

      {current.barbell && <TopBarbell sets={own} profile={profile} />}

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

      <PrAttempt lift={current} sets={own} profile={profile} />

      <Section title="Strength trend" hint="orange = new PR">
        <Pills label="Period" options={PERIODS} value={period} onChange={setPeriod} />
        {points.length < 2 ? <Body>Not enough sessions in this period for a chart.</Body> : (
          <WhenVisible height={TREND_BOX}>
            <TrendChart points={points} prDays={prDays} />
          </WhenVisible>
        )}
      </Section>

      <Section title="Rep maxes" hint="best kg for N reps">
        <RepMaxGrid reps={reps} hot={hot} />
      </Section>

      <Section title="Recent PRs" hint={`last ${Math.min(8, groups.length)}`}>
        <PrList groups={groups} onEdit={edit} />
        <Button label="All PRs →" onPress={() => onFeed(current.id)} />
      </Section>
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 8, paddingTop: 8 },
  titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 },
  stats: { gap: 12 },
  pair: { flexDirection: "row", gap: 12 },
});
