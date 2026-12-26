import { daysAgo, e1rmSeries, exerciseById, MAIN_LIFTS, PR_LABEL, prTimeline, summarize, when, type PlateStock, type Profile } from "@barpath/core";
import { StyleSheet, View } from "react-native";
import { usePlans } from "../lib/plans";
import { useSets } from "../lib/sets";
import { useWorkouts } from "../lib/workouts";
import { AdjustmentCard } from "../ui/AdjustmentCard";
import { Button } from "../ui/Button";
import { CheckinCard } from "../ui/CheckinCard";
import { Empty, Section } from "../ui/Bits";
import { CoachNote } from "../ui/CoachNote";
import { LiftTile } from "../ui/LiftTile";
import { Screen } from "../ui/Screen";
import { TodayPlan } from "../ui/TodayPlan";
import { Body, H2 } from "../ui/Type";

interface TodayProps {
  profile: Pick<Profile, "goal" | "experience">;
  bar: number;
  plates: readonly PlateStock[];
  onLift: (exerciseId: string) => void;
  onTrain: () => void;
  onPlans: () => void;
  onCoach: () => void;
}

export function Today({ profile, bar, plates, onLift, onTrain, onPlans, onCoach }: TodayProps) {
  const sets = useSets();
  const plans = usePlans();
  const workouts = useWorkouts();
  const all = summarize(sets);
  const lifts = MAIN_LIFTS.flatMap((id) => all.find((l) => l.exerciseId === id) ?? []);
  const recent = prTimeline(sets).filter((p) => daysAgo(p.set.at) <= 7);

  return (
    <Screen>
      <TodayPlan plan={plans.find((p) => p.active)} workouts={workouts} sets={sets} bar={bar} plates={plates} onTrain={onTrain} onPlans={onPlans} />
      <CheckinCard workouts={workouts} />
      <AdjustmentCard plan={plans.find((p) => p.active)} profile={profile} />

      <Section title="Your maxes" hint={`${recent.length} PRs this week`}>
        {lifts.length === 0 ? (
          <Empty>
            <H2>Nothing here yet.</H2>
            <Body>Log a few sets of squat, bench, deadlift or overhead press and your maxes land here.</Body>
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

      <CoachNote title="Ask your coach">
        Loads for today, how to move a lift, a tweak to your plan. It reads your history and never changes a plan without your OK. Needs your own AI key (Profile → Coach).
      </CoachNote>
      <Button variant="primary" label="Open chat" onPress={onCoach} />
    </Screen>
  );
}

const s = StyleSheet.create({
  wall: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
});
