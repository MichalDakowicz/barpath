import { daysAgo, e1rmSeries, exerciseById, nextLift, PR_LABEL, prTimeline, summarize, when, type LoggedSet } from "@barpath/core";
import { StyleSheet, View } from "react-native";
import { useSets } from "../lib/sets";
import { Empty, Eyebrow, Section } from "../ui/Bits";
import { Button } from "../ui/Button";
import { CoachNote } from "../ui/CoachNote";
import { LiftTile } from "../ui/LiftTile";
import { Mega } from "../ui/Mega";
import { Screen } from "../ui/Screen";
import { Body, H2 } from "../ui/Type";

function Hype({ sets, onTrain }: { sets: LoggedSet[]; onTrain: (exerciseId: string) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const todays = sets.filter((s) => s.at.startsWith(today));
  const doneToday = todays.length;

  if (doneToday > 0) {
    return (
      <View style={s.hype}>
        <Eyebrow items={["Today", "Session in progress"]} />
        <Mega lead="Nice." word={`${doneToday} sets`} tail="in." accent="green" />
        <Body style={s.lead}>Every set counts toward your maxes. Got one more in you?</Body>
        <Button variant="primary" big label="Keep going" onPress={() => onTrain(todays[todays.length - 1]!.exerciseId)} />
      </View>
    );
  }

  const { ex, last } = nextLift(sets);
  const days = last ? daysAgo(last.at) : null;
  return (
    <View style={s.hype}>
      <Eyebrow items={["Today", days === null ? "Not trained yet" : `Last ${ex.short} ${when(last!.at)}`]} />
      <Mega lead="Time to" word={`${ex.short}.`} accent={ex.accent} />
      <Body style={s.lead}>
        {days === null
          ? `No ${ex.name.toLowerCase()} logged yet. Log your first session and Barpath starts tracking your max.`
          : days >= 5
            ? `${days} days since your last ${ex.short}. The bar is waiting.`
            : `Your ${ex.short} has waited longest.`}
      </Body>
      <Button variant="primary" big label={`Log ${ex.short}`} onPress={() => onTrain(ex.id)} />
    </View>
  );
}

export function Today({ onLift, onTrain }: { onLift: (exerciseId: string) => void; onTrain: (exerciseId: string) => void }) {
  const sets = useSets();
  const lifts = summarize(sets);
  const recent = prTimeline(sets).filter((p) => daysAgo(p.set.at) <= 7);

  return (
    <Screen>
      <Hype sets={sets} onTrain={onTrain} />

      <Section title="Your maxes" hint={`${recent.length} PRs this week`}>
        {lifts.length === 0 ? (
          <Empty>
            <H2>Nothing here yet.</H2>
            <Body>Log a few sets and your maxes land here.</Body>
          </Empty>
        ) : (
          <View style={s.wall}>
            {lifts.map((l) => {
              const ex = exerciseById(l.exerciseId);
              return (
                <LiftTile
                  key={l.exerciseId}
                  name={ex?.name ?? l.exerciseId}
                  value={String(Math.round(l.e1rm))}
                  accent={ex?.accent}
                  points={e1rmSeries(l.sets)}
                  meta={l.lastPr ? `${PR_LABEL[l.lastPr.kind]} ${when(l.lastPr.set.at)}` : "No PR yet"}
                  fresh={!!l.lastPr && daysAgo(l.lastPr.set.at) <= 7}
                  onPress={() => onLift(l.exerciseId)}
                />
              );
            })}
          </View>
        )}
      </Section>

      <CoachNote title="Coach is coming soon">
        Plans, weekly reviews and the “is today a max day?” call arrive once your LLM key is connected. Your goal and coach tone
        already live in your profile.
      </CoachNote>
    </Screen>
  );
}

const s = StyleSheet.create({
  hype: { gap: 16, paddingTop: 8 },
  lead: { fontSize: 17, lineHeight: 24 },
  wall: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
});
