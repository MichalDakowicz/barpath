import { daysAgo, e1rmSeries, exerciseById, PR_LABEL, prTimeline, summarize, when } from "@barpath/core";
import { StyleSheet, View } from "react-native";
import { usePlans } from "../lib/plans";
import { useSets } from "../lib/sets";
import { useWorkouts } from "../lib/workouts";
import { Empty, Section } from "../ui/Bits";
import { CoachNote } from "../ui/CoachNote";
import { LiftTile } from "../ui/LiftTile";
import { Screen } from "../ui/Screen";
import { TodayPlan } from "../ui/TodayPlan";
import { Body, H2 } from "../ui/Type";

interface TodayProps {
  onLift: (exerciseId: string) => void;
  onTrain: () => void;
  onPlans: () => void;
}

export function Today({ onLift, onTrain, onPlans }: TodayProps) {
  const sets = useSets();
  const plans = usePlans();
  const workouts = useWorkouts();
  const lifts = summarize(sets);
  const recent = prTimeline(sets).filter((p) => daysAgo(p.set.at) <= 7);

  return (
    <Screen>
      <TodayPlan plan={plans.find((p) => p.active)} workouts={workouts} sets={sets} onTrain={onTrain} onPlans={onPlans} />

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
  wall: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
});
