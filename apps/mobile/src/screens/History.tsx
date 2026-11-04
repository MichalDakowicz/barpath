import { byDay, dayLabel, exerciseById, kg, PR_LABEL, prTimeline, timeLabel, type StoredSet } from "@barpath/core";
import { useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { removeSet, useSets } from "../lib/sets";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Badge, Empty, Eyebrow, Section } from "../ui/Bits";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { Body, H2, Title } from "../ui/Type";

const PAGE = 14;

function confirmDelete(s: StoredSet) {
  const name = exerciseById(s.exerciseId)?.name ?? s.exerciseId;
  Alert.alert("Delete set?", `${name} ${kg(s.weight)} kg × ${s.reps}. This can't be undone.`, [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => removeSet(s.id) },
  ]);
}

function SetRow({ set, prs }: { set: StoredSet; prs: string[] }) {
  const { colors } = useTheme();
  return (
    <View style={[s.row, { borderColor: colors.line }]}>
      <Text style={[s.time, { color: colors.muted }]}>{timeLabel(set.at)}</Text>
      <View style={s.main}>
        <Text style={[s.w, { color: colors.fg }]}>
          {kg(set.weight)} × {set.reps}
        </Text>
        <Text style={[s.sub, { color: colors.muted }]} numberOfLines={1}>
          {exerciseById(set.exerciseId)?.name ?? set.exerciseId}
          {set.rpe !== undefined && ` · RPE ${set.rpe}`}
        </Text>
      </View>
      {prs.map((p) => (
        <Badge key={p}>{p}</Badge>
      ))}
      <Pressable accessibilityRole="button" accessibilityLabel="Delete set" hitSlop={10} onPress={() => confirmDelete(set)} style={[s.del, { borderColor: colors.line }]}>
        <Text style={{ color: colors.muted }}>✕</Text>
      </Pressable>
    </View>
  );
}

export function History() {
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
                <SetRow key={x.id} set={x} prs={prsBySet.get(x.id) ?? []} />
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
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, borderBottomWidth: 1.5 },
  time: { fontFamily: fonts.mono, fontSize: 12, width: 44 },
  main: { flex: 1, gap: 2 },
  w: { fontFamily: fonts.displayBlack, fontSize: 26, lineHeight: 26, fontVariant: ["tabular-nums"] },
  sub: { fontFamily: fonts.body, fontSize: 13 },
  del: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});
