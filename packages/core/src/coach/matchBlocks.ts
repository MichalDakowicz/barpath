import type { Exercise } from "../exercises";
import type { PlanSession, PlanSet } from "../plan";
import { isWorkSet } from "../setKind";
import { MAX_BLOCKS } from "./chatBlocks";
import { SAVING_TOOLS } from "./tools";

// Which pictures belong under an answer the coach gave without calling `show`. Models read the right data and then
// answer in words only, so code decides, by the question: one picture for each thing it asks. The answer and what the
// turn read only confirm that picture and give its lift, weight or session. An answer has the plan's weights in it
// whatever was asked, so it decides by itself only when the question says nothing clear.

/** A tool of this turn that worked. */
export interface Read {
  name: string;
  args: Record<string, unknown>;
  out: unknown;
}

/** What an answer can be about, from the lifter's data. */
export interface Known {
  /** The lifts of the plan and those read in this turn. */
  lifts: readonly Pick<Exercise, "id" | "name" | "short" | "barbell">[];
  /** The active plan as the app asks for it in the coming sessions, the next one first; empty without one. */
  sessions: readonly PlanSession[];
  /** The session that is up next. */
  next?: string;
  /** Plates on each side for a weight, none when they do not make it. */
  perSide: (weight: number) => readonly number[];
}

type Component = "bar_load" | "lift_trend" | "volume" | "session";
/** The arguments of `show`. */
export type ShowArgs = { component: Component } & Record<string, unknown>;
/** `lift`: the one the question is about. */
interface Turn {
  said: string;
  reply: string;
  reads: readonly Read[];
  known: Known;
  lift?: string;
}
type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x) => !!x && typeof x === "object") : []);
const list = (v: unknown, key: string): Row[] => rows((v as Row | null)?.[key]);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const NUMBER = /(?<![\d.,-])\d+(?:[.,]\d+)?(?![\d-]|[.,]\d)/g;
const value = (text: string) => Number(text.replace(",", "."));
/** The numbers in a text. `alone`: without the weight of a set, like the 85 in "85 kg x 5". */
const numbers = (text: string, alone = false) => [...text.matchAll(NUMBER)].filter((m) => !alone || !/^\s*(kg)?\s*([x×]|for)\s*\d/i.test(text.slice(m.index + m[0].length))).map((m) => value(m[0]));
const same = (a: number, b: number) => Math.abs(a - b) < 0.01;

const escaped = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
/** Whole words, also as "squats", "presses" and "squatting". */
const says = (text: string, words: string, flags = "") => new RegExp(`(?<![\\p{L}\\p{N}])${escaped(words)}(?:e?s|t?ing)?(?![\\p{L}\\p{N}])`, `u${flags}`).test(text);
type Lift = Known["lifts"][number];
/** Ids of the lifts a text names. The press in "bench press" is not the overhead press, so whole names go first, the longest before the rest. */
function namedIn(text: string, lifts: readonly Lift[]): Set<string> {
  const ids = new Set<string>();
  let rest = text;
  for (const l of [...lifts].sort((a, b) => b.name.length - a.name.length)) {
    if (!says(rest, l.name, "i")) continue;
    ids.add(l.id);
    rest = rest.replace(new RegExp(escaped(l.name), "gi"), " ");
  }
  for (const l of lifts) if (says(rest, l.short, "i")) ids.add(l.id);
  return ids;
}
const only = <T>(all: Iterable<T>): T | undefined => ((a) => (a.length === 1 ? a[0] : undefined))([...all]);

/** Ids of the lifts a tool of this turn read by itself or in a list. */
export const liftsRead = (reads: readonly Read[]): string[] => [
  ...new Set(reads.flatMap((r) => (r.name === "get_prs" || r.name === "get_history" ? [r.args.exercise_id, ...rows(r.out).map((x) => x.exercise_id)] : [])).filter((id): id is string => typeof id === "string")),
];

// shortcut: the questions are read in English, like the app; in another language the answer decides.
const ON_THE_BAR = /\b(bar|plates?)\b/i;
const LOADING = /\b(load\w*|weights?|heavy|kg|kilos?)\b/i;
const GOING = /\b(going(?! (to|on)\b)|moving|moved|progress\w*|trend\w*|improv\w*|gone|strong(er)?|weaker|plateau\w*|stall\w*|stuck|max(es)?|1rm|prs?|records?)\b/i;
const HOW_IS = /\bhow(['’]?s| is| are)\b/i;
const ENOUGH = /\b(enough|volume|(hard|weekly) sets)\b|\b(sets|more|less|much)\b.*\b(chest|back(?! squat)|shoulders|biceps|triceps|arms|legs|quads|hamstrings|glutes|calves|abs|muscles?)\b/i;
const DAY = /\b(tomorrow|(mon|tues|wednes|thurs|fri|satur|sun)days?)\b/i;
const COMING = new RegExp(`${DAY.source}|\\b(next|coming|upcoming|today|tonight|this week|sessions?|workouts?)\\b`, "i");
const SETS = /\b(sets?|reps?|should|how much)\b/i;
const PAST = /\b(did|was|were|used|lifted|last|previous\w*|before|ago|yesterday)\b/i;
const REASON_OR_THANKS = /\b(why|how come|reasons?|thanks?|thx|cheers)\b/i;
const HEALTH = /\b(pain\w*|hurt\w*|sore\w*|ach(es?|ing|y)|injur\w*|strain\w*|click\w*|tight\w*|swell\w*|swollen|numb(ness)?|dizz\w*|faint\w*|sick|doctor)\b/i;
const DOUBT = /\b(are you|you|u) (really |quite |absolutely |100% )?(sure|certain)\b|(^|[,.!?]\s*)(really|sure|seriously)\s*\?*\s*$|\b(is|are) (that|this|those|these|it) (really )?(right|correct|true)\s*([?!.]|$)|\bthat(['’]?s| is) (wrong|not (right|correct|true))\b|\bthat (can['’]?t|cannot|can not) be (right|correct|true)\b|\bthat(['’]?s| is) (right|correct)\s*\?|\b(double[- ]?check|check (that |it |this )?again)\b/i;
/** The lifter doubts what the coach said: they want the words checked, not another picture. */
export const isDoubt = (said: string): boolean => DOUBT.test(said);
/** The lifter asks what to load. "Is my bench load going up?" is about the trend, "what weight did I use?" about the log. */
export const asksLoad = (said: string): boolean => !PAST.test(said) && (ON_THE_BAR.test(said) || (LOADING.test(said) && !GOING.test(said)));

/** The picture for one part of a question, null when it asks for none. `lift`: the part names one. */
function pictureFor(part: string, lift: boolean): Component | null {
  if (REASON_OR_THANKS.test(part)) return null;
  if (ENOUGH.test(part)) return "volume";
  const coming = COMING.test(part);
  // "How heavy is Friday?" is about the session.
  if (asksLoad(part) && (lift || !coming || ON_THE_BAR.test(part))) return "bar_load";
  if (GOING.test(part) || (lift && HOW_IS.test(part))) return "lift_trend";
  if (PAST.test(part)) return null;
  // The day or the sets of one lift: what the plan has for it.
  if (lift) return coming || SETS.test(part) ? "bar_load" : null;
  return coming ? "session" : null;
}

/** What a message asks for, each with the one lift it names there or else in the whole message. */
const asked = (said: string, lifts: readonly Lift[]) =>
  said.split(/[?!.;,](?=\s|$)|\n|\b(?:and|but)\b/i).flatMap((part) => {
    const named = namedIn(part, lifts);
    const component = pictureFor(part, named.size > 0);
    return component ? [{ component, lift: only(named.size ? named : namedIn(said, lifts)) }] : [];
  });

/** The lift asked about, once read; without one the lift whose estimated max the turn read and the answer gives. */
function trend({ said, reply, reads, known, lift }: Turn): ShowArgs | null {
  const read = liftsRead(reads);
  if (lift) return read.includes(lift) ? { component: "lift_trend", exercise_id: lift } : null;
  const given = numbers(reply, true);
  const quoted = (e1rm: unknown) => num(e1rm) && e1rm > 0 && given.some((n) => Math.abs(n - e1rm) <= 0.5);
  const ids = new Set(reads.filter((r) => r.name === "get_prs").flatMap((r) => rows(r.out)).flatMap((l) => (quoted(l.best_e1rm) ? [String(l.exercise_id)] : [])));
  if (read.length === 1 && reads.some((r) => r.name === "calc_e1rm" && quoted((r.out as Row).e1rm))) ids.add(read[0]!);
  const named = namedIn(`${said}\n${reply}`, known.lifts);
  const id = only([...ids].filter((x) => read.length === 1 || named.has(x)));
  return id ? { component: "lift_trend", exercise_id: id } : null;
}

const COUNTS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const REPS = new RegExp(`(?:\\bfor|\\d\\s*[x×])\\s*(?:an?\\s+)?(?:(?:hard|heavy|easy|clean|set of|sets? of)\\s+)*(\\d{1,2}|${COUNTS.join("|")})\\b(?!\\s*(?:kg|kilo|lb|day|week|minute|month|hour))|\\b(\\d{1,2}|${COUNTS.join("|")})[\\s-]*(?:reps?|rm)\\b`, "gi");
/** The lifter names a weight, or reps other than these, so the plan's next set is not what they ask about. */
export function asksOther(said: string, reps: number): boolean {
  if (/\d\s*(kg|kilo|lbs?\b|pound)|\b(single|double|triple|max|maxes|1rm|pr)\b/i.test(said)) return true;
  return [...said.matchAll(REPS)].some((m) => {
    const n = (m[1] ?? m[2])!.toLowerCase();
    return (COUNTS.indexOf(n) + 1 || Number(n)) !== reps;
  });
}

interface Load {
  weight: number;
  reps?: unknown;
  rir?: unknown;
}

/** The work sets the plan has for a lift, as bars to draw, the next session first; one for each weight. */
function plannedSets(id: string, known: Known) {
  return known.sessions.flatMap((s) => s.exercises).filter((e) => e.exerciseId === id).flatMap((e) => {
    const loaded = e.sets.filter((s) => isWorkSet(s) && num(s.weight) && s.weight > 0);
    return [...new Set(loaded.map((s) => s.weight!))].map((weight) => {
      const sets = loaded.filter((s) => s.weight === weight);
      return { component: "bar_load" as const, exercise_id: id, weight, sets: sets.length, reps: sets[0]!.reps };
    });
  });
}

/**
 * The planned sets of the lift asked about whose weight the answer gives, the soonest or, for a day the lifter names,
 * the ones it gives first. Otherwise the heaviest weight in the answer that a tool worked out for the bar, or whose
 * plates it lists.
 */
function bar({ said, reply, reads, known, lift: wanted }: Turn): ShowArgs | null {
  const given = numbers(reply);
  const barbells = known.lifts.filter((l) => l.barbell && (!wanted || l.id === wanted));
  if (wanted && barbells.length && reads.some((r) => r.name === "get_plan" || r.name === "get_prs")) {
    const at = (s: { weight: number }) => given.findIndex((n) => same(n, s.weight));
    const planned = plannedSets(wanted, known).filter((s) => at(s) >= 0 && !asksOther(said, s.reps));
    if (planned.length) return DAY.test(said) ? planned.sort((a, b) => at(a) - at(b))[0]! : planned[0]!;
  }
  const worked = reads.flatMap((r): Load[] => {
    const weight = r.name === "plate_math" ? r.args.weight : r.name === "calc_load" ? (r.out as Row).weight : null;
    return num(weight) ? [{ weight, ...(r.name === "calc_load" && { reps: r.args.reps, rir: r.args.rir }) }] : [];
  });
  const listed = given.flatMap((weight): Load[] => {
    const plates = known.perSide(weight);
    return plates.length > 1 && plates.every((p) => given.some((n) => same(n, p))) ? [{ weight }] : [];
  });
  const load = [...worked.filter((w) => given.some((n) => same(n, w.weight))), ...listed].sort((a, b) => b.weight - a.weight || Number(num(b.reps)) - Number(num(a.reps)))[0];
  if (!load) return null;
  const at = (s: PlanSet) => num(s.weight) && same(s.weight, load.weight);
  const inPlan = known.sessions.flatMap((s) => s.exercises).filter((e) => e.sets.some(at));
  const those = barbells.filter((l) => inPlan.some((e) => e.exerciseId === l.id));
  const names = namedIn(`${said}\n${reply}`, known.lifts);
  const lift = only(those) ?? only((those.length ? those : barbells).filter((l) => names.has(l.id)));
  if (!lift) return null;
  const sets = inPlan.find((e) => e.exerciseId === lift.id)?.sets.filter(at) ?? [];
  if (sets[0]) return { component: "bar_load", exercise_id: lift.id, weight: load.weight, sets: sets.length, reps: sets[0].reps };
  if (!num(load.reps)) return null;
  // Worked out from the estimated max, while the plan says what goes on the bar next.
  const next = plannedSets(lift.id, known)[0];
  if (next && !asksOther(said, next.reps)) return next;
  return { component: "bar_load", exercise_id: lift.id, weight: load.weight, reps: load.reps, rir: load.rir };
}

/** "21 hard sets", "about 10 sets". */
const COUNTED = /(\d+(?:[.,]\d+)?)\s+(?:\p{L}+\s+){0,2}sets?\b/giu;
/** The answer gives the hard sets of a muscle that a count of this turn has, whole or a week. */
function volume({ reply, reads }: Turn): ShowArgs | null {
  const given = [...reply.matchAll(COUNTED)].map((m) => value(m[1]!));
  const counts = (sets: unknown, days: number) => num(sets) && sets > 0 && given.some((n) => same(n, sets) || Math.abs(n - (sets / days) * 7) <= 0.5);
  for (const r of reads) {
    const days = r.name === "weekly_volume" && num((r.out as Row).days) ? ((r.out as Row).days as number) : 7;
    const hit =
      r.name === "weekly_volume" ? [...list(r.out, "muscles"), ...list(r.out, "groups")].some((m) => counts(m.sets, days) || counts(parseFloat(String(m.plan_a_week)), 7))
      : r.name === "get_feedback" && list(r.out, "weekly_sets").some((m) => counts(m.sets_last_7_days, 7));
    if (hit) return { component: "volume", days: Math.min(84, Math.max(7, Math.round(days))) };
  }
  return null;
}

/**
 * A session of the plan that was read, by its name and one of its exercises or their sets; without a name the next one,
 * by three of them. Of several the next one, or for a day the lifter names the one the answer starts with.
 */
function session({ said, reply, reads, known }: Turn): ShowArgs | null {
  if (!reads.some((r) => r.name === "get_plan")) return null;
  // "Upper 1" of "Upper 1 - Heavy bench", unless another session starts the same or it is just a lift. With its capitals: "push" is also a word.
  const start = (s: PlanSession) => s.name.split(/\s+[-–—]\s+|[:(,]/)[0]!.trim();
  const own = (n: string) => n.length > 1 && !known.lifts.some((l) => [l.name, l.short].some((x) => x.toLowerCase() === n.toLowerCase()));
  const named = known.sessions.filter((s) => says(reply, s.name) && own(s.name) || (says(reply, start(s)) && own(start(s)) && known.sessions.every((x) => x === s || start(x) !== start(s))));
  const lifts = namedIn(reply, known.lifts);
  const told = (s: PlanSession) => s.exercises.filter((e) => lifts.has(e.exerciseId) || new RegExp(`(?<!\\d)${e.sets.length}\\s*[x×]\\s*${e.sets[0]?.reps}(?!\\d)`).test(reply)).length;
  const isNext = (s: PlanSession) => s.id === known.next;
  const first = DAY.test(said) ? [...named].sort((a, b) => reply.indexOf(start(a)) - reply.indexOf(start(b)))[0] : undefined;
  const s = named.length ? (only(named) ?? first ?? named.find(isNext)) : known.sessions.find((x) => isNext(x) && told(x) >= 3);
  return s && told(s) ? { component: "session", session_id: s.id } : null;
}

const FILL: Record<Component, (turn: Turn) => ShowArgs | null> = { bar_load: bar, lift_trend: trend, volume, session };

/** The pictures an answer lacks, two in all. `said` is the message it answers, `drawn` what the model has shown itself. */
export function matchBlocks(said: string, reply: string, reads: readonly Read[], known: Known, drawn: readonly string[] = []): ShowArgs[] {
  if (!reads.length || isDoubt(said) || HEALTH.test(said) || reads.some((r) => SAVING_TOOLS.includes(r.name))) return [];
  const turn = { said, reply, reads, known };
  const things = asked(said, known.lifts);
  if (things.length) {
    const made = things.filter((t) => !drawn.includes(t.component)).map((t) => FILL[t.component]({ ...turn, lift: t.lift })).filter((b) => b !== null);
    return made.filter((b, i) => made.findIndex((x) => x.component === b.component && x.exercise_id === b.exercise_id) === i).slice(0, MAX_BLOCKS - drawn.length);
  }
  if (drawn.length || PAST.test(said) || REASON_OR_THANKS.test(said)) return [];
  // Never of another lift than the one they name.
  const lifts = namedIn(said, known.lifts);
  const block = Object.values(FILL).map((fill) => fill(turn)).find((b) => b && (!lifts.size || !b.exercise_id || lifts.has(String(b.exercise_id))));
  return block ? [block] : [];
}
