import { BLOCK_LABEL, cyclePosition, type CyclePosition } from "../blocks";
import type { ExerciseLookup } from "../exercises";
import { kg, listed } from "../format";
import type { Plan, PlanExercise, PlanSession, PlanSet, Workout } from "../plan";
import { nextSession } from "../plan";
import { plateMath, PLENTY, type PlateStock } from "../plates";
import { prescribedSession, type LastLift, type PrescribeOptions } from "../prescribe";
import type { EffortScale } from "../profile";
import { comingSessions } from "./days";
import { runsOf } from "./diff";

// The plan as the coach reads it: what the lifter does next, in words that can be said as they are. Given the saved
// plan, a small model counted the sets wrong, took the session with the lift's name for the next one that has the
// lift, and worked out a load of its own. Dates stay YYYY-MM-DD here; withDays makes them speakable.

/** A session still to come, as the app will ask for it that day. */
export interface Coming {
  /** Null in a plan without fixed days. */
  day: string | null;
  session: PlanSession;
  at: CyclePosition | null;
}

/** One round of the plan from here, the next session first. Workouts and `today` are in the lifter's wall time. */
export function comingRound(plan: Plan, workouts: readonly Workout[], today: string, options: PrescribeOptions): Coming[] {
  const next = nextSession(plan, workouts);
  if (!next) return [];
  const dated = comingSessions(plan, workouts, today);
  const from = plan.sessions.indexOf(next);
  const round = dated.length ? dated : plan.sessions.map((_, i) => ({ day: null, session: plan.sessions[(from + i) % plan.sessions.length]! }));
  const done = [...workouts];
  return round.map(({ day, session }) => {
    const at = `${day ?? today}T12:00:00.000Z`;
    const now = new Date(at);
    const out = { day, session: prescribedSession(plan, session, done, { ...options, now }), at: cyclePosition(plan, done, now) };
    // The cycle moves on once a week was trained, so a session two weeks from here needs the ones before it.
    done.push({ id: `${at} ${session.id}`, planId: plan.id, sessionId: session.id, name: session.name, startedAt: at, endedAt: at, exercises: [] });
    return out;
  });
}

const effort = (rir: number, scale: EffortScale) => (scale === "rir" ? `RIR ${rir}` : `RPE ${10 - rir} (${rir} in reserve)`);

/** "3 sets of 6 at 102.5 kg, RIR 3". */
export const setsSaid = (sets: readonly PlanSet[], scale: EffortScale): string =>
  runsOf(sets, (s) => `${s.reps}${s.weight ? ` at ${kg(s.weight)} kg` : ""}${s.rir === undefined ? "" : `, ${effort(s.rir, scale)}`}${s.kind && s.kind !== "normal" ? ` (${s.kind})` : ""}`)
    .map((r) => `${r.n} ${r.n === 1 ? "set" : "sets"} of ${r.text}`)
    .join(", then ");

/** "each side 25, 15 and 1.25 kg". */
export function platesSaid(weight: number, bar: number, plates: readonly PlateStock[]): string {
  if (weight < bar) return `lighter than the ${kg(bar)} kg bar`;
  const load = plateMath(weight, bar, plates);
  const side = load.perSide.length ? `each side ${listed(load.perSide.map(kg))} kg` : "just the bar";
  return kg(load.total) === kg(weight) ? side : `their plates come closest with ${kg(load.total)} kg: ${side}`;
}

/** What the app loads with. Without a saved gym that is the bar and plates of the profile, which is no gap: the coach used to say it could not work out plates. */
export function barSaid(bar: number, plates: readonly PlateStock[], gymSaved: boolean): string {
  const sizes = plates.filter((p) => p.count > 1).map((p) => `${kg(p.kg)}${p.count < PLENTY ? ` (${Math.floor(p.count / 2)} a side)` : ""}`);
  return `${kg(bar)} kg bar, ${sizes.length ? `plates of ${listed(sizes)} kg` : "no plates"}${gymSaved ? "" : ". These are set up; do not ask for a gym or plates"}`;
}

export interface Loading {
  bar: number;
  plates: readonly PlateStock[];
  lookup: ExerciseLookup;
  last: (exerciseId: string) => LastLift | undefined;
  scale: EffortScale;
}

function exerciseSaid(e: PlanExercise, l: Loading): string {
  const x = l.lookup(e.exerciseId);
  const weights = [...new Set(e.sets.flatMap((s) => s.weight || []))];
  const plates = x?.barbell ? weights.map((w) => `${weights.length > 1 ? `${kg(w)} kg is ` : ""}${platesSaid(w, l.bar, l.plates)}`) : [];
  const last = weights.length || x?.equipment === "body only" ? undefined : l.last(e.exerciseId);
  return [setsSaid(e.sets, l.scale), ...plates, ...(last ? [`no weight planned, last time ${kg(last.weight)} kg for ${last.reps}`] : [])].join("; ");
}

const dayOf = (c: Coming, i: number) => c.day ?? (i ? `no fixed day, ${i} ${i === 1 ? "session" : "sessions"} later` : "no fixed day, up next");

/** The next session that has the lift, with its sets and plates; null when the plan has none. */
export function nextOf(exerciseId: string, coming: readonly Coming[], l: Loading) {
  const i = coming.findIndex((c) => c.session.exercises.some((e) => e.exerciseId === exerciseId && e.sets.length));
  if (i < 0) return null;
  const c = coming[i]!;
  return { day: dayOf(c, i), session: c.session.name, sets: exerciseSaid(c.session.exercises.find((e) => e.exerciseId === exerciseId && e.sets.length)!, l) };
}

const cycleSaid = (at: CyclePosition) => `${BLOCK_LABEL[at.block.kind].toLowerCase()} week ${at.week + 1} of ${at.weeks}, week ${at.cycleWeek + 1} of ${at.totalWeeks} in the cycle`;

/** What get_plan tells the coach. `trainedToday`: a session of the plan was finished today; `setsAWeek` comes from weekSaid. */
export function planFacts(a: Loading & { plan: Plan; coming: readonly Coming[]; today: string; trainedToday: boolean; gymSaved: boolean; setsAWeek: string }) {
  const { plan, coming } = a;
  const name = (id: string) => a.lookup(id)?.name ?? id;
  const lifts = [...new Set(coming.flatMap((c) => c.session.exercises).filter((e) => a.lookup(e.exerciseId)?.barbell && e.sets.some((s) => s.weight)).map((e) => e.exerciseId))];
  const now = !plan.trainingDays.length ? "no fixed training days" : a.trainedToday ? "today's session is done" : coming[0]?.day === a.today ? "a training day" : "not a training day";
  return {
    name: plan.name,
    today: `${a.today}: ${now}`,
    bar_and_plates: barSaid(a.bar, a.plates, a.gymSaved),
    next_time: lifts.map((id) => ({ exercise_id: id, lift: name(id), ...nextOf(id, coming, a) })),
    sessions: coming.map((c, i) => ({
      day: dayOf(c, i),
      session: c.session.name,
      ...(c.at && c.at.cycleWeek !== coming[i - 1]?.at?.cycleWeek && { cycle: cycleSaid(c.at) }),
      exercises: c.session.exercises.filter((e) => e.sets.length).map((e) => `${name(e.exerciseId)}: ${exerciseSaid(e, a)}`),
    })),
    sets_a_week: a.setsAWeek,
  };
}
