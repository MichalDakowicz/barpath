import { bestE1rm, calibrationLifts, cyclePosition, exerciseById, liftLookups, planDay, prescribedSession, setsSummary, type Accent, type Plan, type PlanSession, type PlateStock, type StoredSet, type Workout } from "@barpath/core";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { positionLabel, useRound } from "../lib/cycle";
import { activeWorkout, beginWorkout } from "../lib/workouts";
import { Eyebrow } from "./Bits";
import { Button } from "./Button";
import { CalibrationNote } from "./CalibrationNote";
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
  bar: number;
  plates: readonly PlateStock[];
  onTrain: () => void;
  onPlans: () => void;
}

/** Top of Today: the workout in progress, today's planned session, a rest day, or no plan yet. */
export function TodayPlan({ plan, workouts, sets, bar, plates, onTrain, onPlans }: TodayPlanProps) {
  const round = useRound(bar, plates);
  const open = activeWorkout(workouts);
  const day = plan ? planDay(plan, workouts) : null;
  const at = useMemo(() => (plan ? cyclePosition(plan, workouts) : null), [plan, workouts]);
  const lookups = useMemo(() => liftLookups(sets), [sets]);
  const next = day?.session;
  const made = useMemo(() => (plan && next ? prescribedSession(plan, next, workouts, { round, ...lookups }) : null), [plan, next, workouts, round, lookups]);
  const calibrating = useMemo(() => {
    if (!made) return [];
    // All-time bests: a lift logged long ago still has an e1RM to load from.
    const e1rms = Object.fromEntries(made.exercises.map((e) => [e.exerciseId, bestE1rm(sets.filter((x) => x.exerciseId === e.exerciseId)) ?? 0]));
    return calibrationLifts(made, e1rms);
  }, [made, sets]);
  const start = (planned: boolean) => {
    beginWorkout(planned && plan ? plan : undefined, planned && made ? made : undefined);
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
        <Button label="Train again" onPress={() => start(true)} />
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
        <Button label="Empty workout" onPress={() => start(false)} />
      </View>
    );
  }

  if (!day.training) {
    return (
      <View style={s.hype}>
        <Eyebrow items={["Today", "Rest day"]} />
        <Title>Rest day</Title>
        <Body style={s.lead}>
          Next: {day.session.name} {inDays(day.daysUntil)}. {outline(made ?? day.session)}
        </Body>
        <Button label="Train anyway" onPress={() => start(true)} />
      </View>
    );
  }

  const index = plan.sessions.findIndex((x) => x.id === day.session.id);
  return (
    <View style={s.hype}>
      <Eyebrow items={at ? ["Today", plan.name, positionLabel(at)] : ["Today", plan.name]} />
      <Mega lead="Time to" word={`${day.session.name}.`} accent={ACCENTS[index % ACCENTS.length]} />
      {at?.block.kind === "test" && <Body style={s.lead}>Test week: max day. Work up to heavy singles.</Body>}
      <Body style={s.lead}>{outline(made ?? day.session)}</Body>
      {calibrating.length > 0 && <CalibrationNote lifts={calibrating} />}
      <Button variant="primary" big label="Start workout" onPress={() => start(true)} />
    </View>
  );
}

const s = StyleSheet.create({
  hype: { gap: 14, paddingTop: 8 },
  lead: { fontSize: 16, lineHeight: 23 },
});
