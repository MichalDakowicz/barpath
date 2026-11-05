import { bySet, filterPrs, liftsIn, PERIODS, PR_LABEL, prTimeline, type Period, type PrKind, type Profile, type StoredSet } from "@barpath/core";
import { useRef, useState } from "react";
import { StyleSheet, View, type ScrollViewInstance } from "react-native";
import { useSets } from "../lib/sets";
import { Eyebrow } from "../ui/Bits";
import { Chip } from "../ui/Chip";
import { LiftPicker } from "../ui/LiftPicker";
import { LogPr } from "../ui/LogPr";
import { Pills } from "../ui/Pills";
import { PrList } from "../ui/PrList";
import { Screen } from "../ui/Screen";
import { Body, Title } from "../ui/Type";

type KindFilter = PrKind | "any";

const KINDS: { id: KindFilter; label: string }[] = [
  { id: "any", label: "All" },
  ...(Object.entries(PR_LABEL) as [PrKind, string][]).map(([id, label]) => ({ id, label })),
];

/** Every PR across lifts, filtered by lift, record type and period. */
export function PrFeed({ exercise, profile }: { exercise: string | null; profile: Profile }) {
  const sets = useSets();
  const timeline = prTimeline(sets);
  const lifts = liftsIn(timeline.map((p) => p.set));
  const [lift, setLift] = useState(exercise && lifts.some((e) => e.id === exercise) ? exercise : undefined);
  const [kind, setKind] = useState<KindFilter>("any");
  const [period, setPeriod] = useState<Period>("all");
  const [editing, setEditing] = useState<StoredSet | null>(null);
  const page = useRef<ScrollViewInstance>(null);
  // Newest first from the filter; the list wants oldest first.
  const groups = bySet(filterPrs(timeline, { exerciseId: lift, kind: kind === "any" ? undefined : kind, period })).reverse();
  const total = bySet(timeline).length;

  return (
    <Screen ref={page}>
      <View style={s.head}>
        <Eyebrow items={["Records", `${total} PR${total === 1 ? "" : "s"} total`]} />
        <Title>PR feed</Title>
      </View>
      {editing && <LogPr key={editing.id} lift={editing.exerciseId} profile={profile} editing={editing} onSaved={() => undefined} onClose={() => setEditing(null)} />}
      <View style={s.filters}>
        <View style={s.lifts}>
          <Chip label="All lifts" on={lift === undefined} onPress={() => setLift(undefined)} />
          <LiftPicker lifts={lifts} value={lift} onPick={setLift} />
        </View>
        <Pills label="Record type" options={KINDS} value={kind} onChange={setKind} />
        <Pills label="Period" options={PERIODS} value={period} onChange={setPeriod} />
      </View>
      {groups.length ? (
        <PrList
          groups={groups}
          limit={groups.length}
          showLift={lift === undefined}
          onEdit={(set) => {
            setEditing(set);
            page.current?.scrollTo({ y: 0, animated: true });
          }}
        />
      ) : (
        <Body>{total ? "No PRs match these filters." : "No PRs yet. Every set you log is checked for one."}</Body>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 8, paddingTop: 8 },
  filters: { gap: 12 },
  lifts: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
});
