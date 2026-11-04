import { exerciseById, planDay, setsSummary, type Accent, type Plan, type PlanSession, type StoredSet, type Workout } from "@barpath/core";
import { StyleSheet, View } from "react-native";
import { activeWorkout, beginWorkout } from "../lib/workouts";
import { Eyebrow } from "./Bits";
import { Button } from "./Button";
import { Mega } from "./Mega";
import { Body, Title } from "./Type";

const ACCENTS: Accent[] = ["orange", "blue", "green", "pink", "yellow", "red"];

const today = () => new Date().toISOString().slice(0, 10);

const outline = (session: PlanSession) =>
  session.exercises.map((e) => `${exerciseById(e.exerciseId)?.name ?? e.exerciseId} ${setsSummary(e.sets)}`).join(" · ") || "No exercises yet.";

const inDays = (n: number) => (n === 1 ? "tomorrow" : `in ${n} days`);

interface TodayPlanProps {
  plan: Plan | undefined;
  workouts: Workout[];
  sets: StoredSet[];
  onTrain: () => void;
  onPlans: () => void;
}

/** Top of Today: the workout in progress, today's planned session, a rest day, or no plan yet. */
export function TodayPlan({ plan, workouts, sets, onTrain, onPlans }: TodayPlanProps) {
  const open = activeWorkout(workouts);
  const day = plan ? planDay(plan, workouts) : null;
  const start = (session?: PlanSession) => {
    beginWorkout(session && plan, session);
    onTrain();
  };

  if (open) {
    const logged = sets.filter((s) => s.workoutId === open.id).length;
    return (
      <View style={s.hype}>
        <Eyebrow items={["Today", "Workout in progress"]} />
        <Mega lead="Back to" word={`${open.name}.`} accent="green" />
        <Body style={s.lead}>{logged === 1 ? "1 set logged so far." : `${logged} sets logged so far.`}</Body>
        <Button variant="primary" big label="Resume workout" onPress={onTrain} />
      </View>
    );
  }

  const doneToday = workouts.find((w) => w.endedAt?.startsWith(today()));
  if (doneToday && day) {
    return (
      <View style={s.hype}>
        <Eyebrow items={["Today", "Done"]} />
        <Title>{doneToday.name} done</Title>
        <Body style={s.lead}>Next up: {day.session.name}{day.daysUntil > 0 ? `, ${inDays(day.daysUntil)}` : ""}.</Body>
        <Button label="Train again" onPress={() => start(day.session)} />
      </View>
    );
  }

  if (!plan || !day) {
    return (
      <View style={s.hype}>
        <Eyebrow items={["Today", "No plan yet"]} />
        <Title>{plan ? "Your plan is empty" : "Build your plan"}</Title>
        <Body style={s.lead}>Set up your sessions once and Today tells you what's next, with every set ready to log.</Body>
        <Button variant="primary" label={plan ? "Edit plan" : "Build a plan"} onPress={onPlans} />
        <Button label="Empty workout" onPress={() => start()} />
      </View>
    );
  }

  if (!day.training) {
    return (
      <View style={s.hype}>
        <Eyebrow items={["Today", "Rest day"]} />
        <Title>Rest day</Title>
        <Body style={s.lead}>
          Next: {day.session.name} {inDays(day.daysUntil)}. {outline(day.session)}
        </Body>
        <Button label="Train anyway" onPress={() => start(day.session)} />
      </View>
    );
  }

  const index = plan.sessions.findIndex((x) => x.id === day.session.id);
  return (
    <View style={s.hype}>
      <Eyebrow items={["Today", plan.name]} />
      <Mega lead="Time to" word={`${day.session.name}.`} accent={ACCENTS[index % ACCENTS.length]} />
      <Body style={s.lead}>{outline(day.session)}</Body>
      <Button variant="primary" big label="Start workout" onPress={() => start(day.session)} />
    </View>
  );
}

const s = StyleSheet.create({
  hype: { gap: 14, paddingTop: 8 },
  lead: { fontSize: 16, lineHeight: 23 },
});
