import { byDay, dayLabel, kg, PR_LABEL, prTimeline, type EffortScale } from "@barpath/core";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSets } from "../lib/sets";
import { Empty, Eyebrow, Section } from "../ui/Bits";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { SetRow } from "../ui/SetRow";
import { Body, H2, Title } from "../ui/Type";

const PAGE = 14;

export function History({ scale }: { scale: EffortScale }) {
  const sets = useSets();
  const [shown, setShown] = useState(PAGE);
  const prsBySet = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of prTimeline(sets)) m.set(p.set.id, [...(m.get(p.set.id) ?? []), PR_LABEL[p.kind]]);
    return m;
  }, [sets]);
  const days = byDay(sets);

  return (
    <Screen>
      <View style={s.head}>
        <Eyebrow items={["History", `${days.length} training days`, `${sets.length} sets`]} />
        <Title>Every set you've logged</Title>
      </View>

      {days.length === 0 ? (
        <Empty>
          <H2>No sets yet</H2>
          <Body>Every set you log shows up here.</Body>
        </Empty>
      ) : (
        days.slice(0, shown).map(([day, list]) => (
          <Section key={day} title={dayLabel(day)} hint={`${list.length} sets · ${kg(list.reduce((t, x) => t + x.weight * x.reps, 0))} kg`}>
            <View>
              {list.map((x) => (
                <SetRow key={x.id} set={x} prs={prsBySet.get(x.id) ?? []} scale={scale} />
              ))}
            </View>
          </Section>
        ))
      )}

      {days.length > shown && <Button label="Show older days" onPress={() => setShown((n) => n + PAGE)} />}
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 8, paddingTop: 8 },
});
