import { BLOCK_LABEL, type CyclePosition } from "../blocks";
import type { Exercise, ExerciseLookup } from "../exercises";
import { dayLabel, kg } from "../format";
import { landmarksFor, type LandmarkOverride } from "../landmarks";
import { MUSCLE_LABEL, MUSCLES } from "../muscles";
import type { Plan, PlanSession } from "../plan";
import { plateMath, type PlateStock } from "../plates";
import type { LoggedSet } from "../pr";
import type { Experience } from "../profile";
import { e1rmSeries, prTimeline, type Point } from "../progress";
import { loggedVolume } from "../volume";
import { calcLoad } from "./calc";
import { BLOCK_VERSION, type BarLoadBlock, type LiftTrendBlock, type SessionBlock, type VolumeBlock } from "./chatBlocks";
import { setsText } from "./diff";
import { BadToolArgs } from "./tools";

// The numbers of a block the coach shows, from the lifter's data. What would be an empty or misleading
// picture is refused with a reason, and the coach says it in words.

type Made<B> = Omit<B, "id">;

const DAY_MS = 864e5;
const TEXT_MAX = 600;
/** More days than this and the line shows the best of each week, or light and heavy days make it a comb. */
const MAX_POINTS = 40;
/** A single day can be a light one, so both ends of a trend are the best of this many days. */
const END_DAYS = 14;
/** With a shorter history there is no change to speak of. */
const MIN_SPAN_DAYS = 28;

const time = (day: string) => Date.parse(`${day}T00:00:00Z`);
const half = (v: number) => Math.round(v * 2) / 2;
const best = (points: readonly Point[]) => Math.max(...points.map((p) => p.value));
/** Never ends in half a character, which the database would refuse. */
const cut = (text: string) => (text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 1).replace(/[\uD800-\uDBFF]$/, "")}…` : text);
const listed = (words: readonly string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : (words[0] ?? ""));
const whole = (v: unknown, name: string, lo: number, hi: number): number => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < lo || v > hi) throw new BadToolArgs(`${name} must be a whole number from ${lo} to ${hi}`);
  return v;
};

function bestOfWeeks(points: readonly Point[]): Point[] {
  const weeks = new Map<number, Point>();
  for (const p of points) {
    const week = Math.floor(time(p.day) / DAY_MS / 7);
    if (p.value > (weeks.get(week)?.value ?? 0)) weeks.set(week, p);
  }
  return [...weeks.values()];
}

/** The estimated max of a lift over the last weeks. `sets` is the whole history of the lift. */
export function liftTrendBlock(a: { exercise: Exercise; sets: readonly LoggedSet[]; weeks: unknown; now: Date }): Made<LiftTrendBlock> {
  const asked = whole(a.weeks ?? 12, "weeks", 4, 52);
  const from = a.now.getTime() - asked * 7 * DAY_MS;
  const days = e1rmSeries([...a.sets]).filter((p) => time(p.day) >= from);
  if (days.length < 2) throw new BadToolArgs(`${a.exercise.name} was done on ${days.length} day${days.length ? "" : "s"} in the last ${asked} weeks in sets of 10 reps or fewer with a weight, too little for a picture; say it in words or ask for more weeks`);

  const [first, last] = [time(days[0]!.day), time(days.at(-1)!.day)];
  const now = half(best(days.filter((p) => time(p.day) > last - END_DAYS * DAY_MS)));
  const span = (last - first) / DAY_MS;
  const change = span < MIN_SPAN_DAYS ? null : now - half(best(days.filter((p) => time(p.day) < first + END_DAYS * DAY_MS)));
  const weeks = Math.max(1, Math.round(span / 7));
  const points = (days.length > MAX_POINTS ? bestOfWeeks(days) : days).map((p) => ({ day: p.day, value: Math.round(p.value * 10) / 10 }));
  const shown = new Set(points.map((p) => p.day));
  const prDays = [...new Set(prTimeline([...a.sets]).map((p) => p.set.at.slice(0, 10)))].filter((d) => shown.has(d));
  const since = a.now.getTime() - last > MIN_SPAN_DAYS * DAY_MS ? days.at(-1)!.day : null;

  const moved = change === null ? "" : change === 0 ? `, no change in ${weeks} weeks` : `, ${change > 0 ? "up" : "down"} ${kg(Math.abs(change))} kg in ${weeks} weeks`;
  return {
    v: BLOCK_VERSION, component: "lift_trend", exerciseId: a.exercise.id, name: a.exercise.name, points, prDays, now, change, weeks, since,
    text: cut(`${a.exercise.name}: estimated max ${kg(now)} kg${moved}.${since ? ` Last done ${dayLabel(since)}.` : ""}`),
  };
}

const same = (a: number, b: number) => Math.abs(a - b) < 0.01;
/** Further off than this and the picture would show another weight. */
const MAX_OFF_KG = 2.5;

export interface BarLoadInput {
  exercise: Exercise;
  weight: unknown;
  sets: unknown;
  reps: unknown;
  rir: unknown;
  bar: number;
  plates: readonly PlateStock[];
  /** Weights of this lift, lifted and planned for this week. */
  logged: readonly number[];
  planned: readonly number[];
  /** Best estimated maxes the coach's tools give for it. */
  e1rms: readonly number[];
  /** The message the coach is answering. */
  said: string;
}

/** Weights the lifter wrote themselves; in pounds they are no use here. */
const saidWeights = (text: string) => (/\d\s*(lb|#)|pound/i.test(text) ? [] : [...text.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(",", "."))));

/**
 * A loaded bar. The model names the weight, so it is checked first: it has to be one they have lifted, one their
 * plan has this week, one that comes out of their best for these reps, or one they wrote themselves.
 */
export function barLoadBlock(a: BarLoadInput): Made<BarLoadBlock> {
  if (!a.exercise.barbell) throw new BadToolArgs(`${a.exercise.name} is not done with a barbell`);
  const reps = whole(a.reps, "reps", 1, 30);
  const sets = a.sets === undefined ? null : whole(a.sets, "sets", 1, 20);
  const rir = a.rir === undefined ? 0 : whole(a.rir, "rir", 0, 10);
  const { weight } = a;
  if (typeof weight !== "number" || !Number.isFinite(weight) || weight <= 0) throw new BadToolArgs("weight must be a positive number");
  const worked = a.e1rms.filter((x) => x > 0).flatMap((e1rm) => [calcLoad({ e1rm, reps, rir, bar: a.bar, plates: a.plates }).weight, calcLoad({ e1rm, reps, rir }).weight]);
  if (![...a.logged, ...a.planned, ...worked, ...saidWeights(a.said)].some((w) => same(w, weight))) {
    const known = [["in the plan this week", a.planned], [`from their best for a set of ${reps} with ${rir} in reserve`, worked]] as const;
    const hints = known.flatMap(([what, list]) => (list.length ? [`${what}: ${[...new Set(list)].sort((x, y) => x - y).join(", ")} kg`] : []));
    throw new BadToolArgs(`nothing in their data backs up ${weight} kg, so it is not shown.${hints.length ? ` ${hints.join("; ")}.` : ""} Show one of theirs or leave the picture out`);
  }
  if (weight < a.bar) throw new BadToolArgs(`${weight} kg is lighter than their ${a.bar} kg bar`);
  const load = plateMath(weight, a.bar, a.plates);
  if (weight - load.total > MAX_OFF_KG) throw new BadToolArgs(`their plates do not make ${weight} kg, the closest is ${load.total} kg`);
  const exact = same(load.total, weight);
  const side = load.perSide.length ? `On each side: ${listed(load.perSide.map(kg))} kg.` : "Just the bar.";
  return {
    v: BLOCK_VERSION, component: "bar_load", name: a.exercise.name, weight, sets, reps, perSide: load.perSide, exact,
    text: cut(`${a.exercise.name}: ${kg(weight)} kg, ${sets === null ? "" : `${sets} × `}${reps} ${reps === 1 && sets === null ? "rep" : "reps"}. ${exact ? "" : `Your plates come closest with ${kg(load.total)} kg. `}${side}`),
  };
}

/** A session of the active plan as it is trained this week. `session` has the loads of the week. */
export function sessionBlock(a: { plan: Plan; session: PlanSession; at: CyclePosition | null; lookup: ExerciseLookup }): Made<SessionBlock> {
  const { plan, session, at, lookup } = a;
  if (!session.exercises.some((e) => e.sets.length)) throw new BadToolArgs(`${session.name} has no exercises yet`);
  const exercises = session.exercises.filter((e) => e.sets.length).map((e) => ({ name: lookup(e.exerciseId)?.name ?? e.exerciseId, sets: setsText(e.sets) }));
  const open = session.exercises.some((e) => lookup(e.exerciseId)?.equipment !== "body only" && e.sets.some((s) => s.weight === undefined));
  return {
    v: BLOCK_VERSION, component: "session", planId: plan.id, sessionId: session.id, name: session.name, week: at?.cycleWeek ?? null, exercises,
    plan: at ? `${plan.name}, ${BLOCK_LABEL[at.block.kind].toLowerCase()} week ${at.week + 1} of ${at.weeks}` : plan.name,
    weightNote: open ? "No weight on a lift: it starts from your last sets, or you find it the first time." : null,
    text: cut(`${session.name}: ${exercises.map((e) => `${e.name} ${e.sets}`).join("; ")}.`),
  };
}

/** Hard sets a week per muscle against the range that works. */
export function volumeBlock(a: { sets: readonly LoggedSet[]; days: unknown; experience: Experience | null; landmarks: readonly LandmarkOverride[]; now: Date; lookup: ExerciseLookup }): Made<VolumeBlock> {
  const asked = whole(a.days ?? 7, "days", 7, 84);
  // Someone who started two weeks ago did not train too little for a month.
  const trained = Math.ceil((a.now.getTime() - Math.min(...a.sets.map((s) => Date.parse(s.at)))) / DAY_MS);
  const days = Math.max(7, Math.min(asked, trained));
  const done = loggedVolume(a.sets, new Date(a.now.getTime() - days * DAY_MS).toISOString(), a.now.toISOString(), a.lookup);
  const marks = landmarksFor(a.experience, a.landmarks);
  const muscles = MUSCLES.filter((m) => done[m]).map((m) => ({ muscle: m, label: MUSCLE_LABEL[m], sets: Math.round((done[m]! / days) * 70) / 10, min: marks[m].mev, max: marks[m].mrv }));
  if (!muscles.length) throw new BadToolArgs(`no hard sets in the last ${asked} days, so there is nothing to draw`);
  const none = MUSCLES.filter((m) => !done[m]).map((m) => MUSCLE_LABEL[m]);
  return {
    v: BLOCK_VERSION, component: "volume", days, muscles, none,
    text: cut(`Hard sets ${days === 7 ? "in the last 7 days" : `a week, over the last ${days} days`}: ${muscles.map((m) => `${m.label.toLowerCase()} ${m.sets} (range ${m.min} to ${m.max})`).join(", ")}.${none.length ? ` Nothing for ${listed(none.map((n) => n.toLowerCase()))}.` : ""}`),
  };
}
