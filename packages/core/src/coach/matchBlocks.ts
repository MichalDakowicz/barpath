import type { Exercise } from "../exercises";
import type { PlanSession, PlanSet } from "../plan";
import { MAX_BLOCKS } from "./chatBlocks";
import { SAVING_TOOLS } from "./tools";

// Which pictures belong under an answer the coach gave without calling `show`. Models read the right data and then
// answer in words only, so code decides: a turn that read what a block draws, and whose answer gives the number or
// the session the block is about, gets the block. Reading alone is not enough ("are you sure?" reads the same sets),
// and an answer about several lifts, or a turn that saved or planned something, gets none.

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
  /** The active plan with the loads of this week; empty without one. */
  sessions: readonly PlanSession[];
  /** The session that is up next. */
  next?: string;
  /** Plates on each side for a weight, none when they do not make it. */
  perSide: (weight: number) => readonly number[];
}

/** The arguments of `show`. */
export type ShowArgs = { component: string } & Record<string, unknown>;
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
/** Whole words, a plural s or not. */
const says = (text: string, words: string, flags = "") => new RegExp(`(?<![\\p{L}\\p{N}])${escaped(words)}s?(?![\\p{L}\\p{N}])`, `u${flags}`).test(text);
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
const only = <T>(all: readonly T[]): T | undefined => (all.length === 1 ? all[0] : undefined);

/** Ids of the lifts a tool of this turn read by itself or in a list. */
export const liftsRead = (reads: readonly Read[]): string[] => [
  ...new Set(reads.flatMap((r) => (r.name === "get_prs" || r.name === "get_history" ? [r.args.exercise_id, ...rows(r.out).map((x) => x.exercise_id)] : [])).filter((id): id is string => typeof id === "string")),
];

/** One lift whose estimated max the turn read and the answer gives. */
function trend(said: string, reply: string, reads: readonly Read[], known: Known): ShowArgs | null {
  const given = numbers(reply, true);
  const quoted = (e1rm: unknown) => num(e1rm) && e1rm > 0 && given.some((n) => Math.abs(n - e1rm) <= 0.5);
  const read = liftsRead(reads);
  const ids = new Set(reads.filter((r) => r.name === "get_prs").flatMap((r) => rows(r.out)).flatMap((l) => (quoted(l.best_e1rm) ? [String(l.exercise_id)] : [])));
  if (read.length === 1 && reads.some((r) => r.name === "calc_e1rm" && quoted((r.out as Row).e1rm))) ids.add(read[0]!);
  const named = namedIn(`${said}\n${reply}`, known.lifts);
  const lift = only([...ids].filter((id) => read.length === 1 || named.has(id)));
  return lift ? { component: "lift_trend", exercise_id: lift } : null;
}

/** shortcut: English, like the app; in another language the answer has to give the estimated max. */
const PROGRESS = /\b(going|moving|progress\w*|trend\w*|improv\w*|stronger|weaker|plateau\w*|stall\w*|stuck)\b/i;
/** The one lift the lifter asked about and the turn read, when they asked how it is going and the answer has no estimated max. */
function asked(said: string, reads: readonly Read[], known: Known): ShowArgs | null {
  const read = liftsRead(reads);
  const lift = PROGRESS.test(said) ? only([...namedIn(said, known.lifts)].filter((id) => read.includes(id))) : undefined;
  return lift ? { component: "lift_trend", exercise_id: lift } : null;
}

interface Load {
  weight: number;
  reps?: unknown;
  rir?: unknown;
}

/** The heaviest weight in the answer that a tool worked out for the bar, or whose plates the answer lists. */
function bar(said: string, reply: string, reads: readonly Read[], known: Known): ShowArgs | null {
  const given = numbers(reply);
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
  const barbells = known.lifts.filter((l) => l.barbell);
  const those = barbells.filter((l) => inPlan.some((e) => e.exerciseId === l.id));
  const names = namedIn(`${said}\n${reply}`, known.lifts);
  const lift = only(those) ?? only((those.length ? those : barbells).filter((l) => names.has(l.id)));
  if (!lift) return null;
  const sets = inPlan.find((e) => e.exerciseId === lift.id)?.sets.filter(at) ?? [];
  if (sets[0]) return { component: "bar_load", exercise_id: lift.id, weight: load.weight, sets: sets.length, reps: sets[0].reps };
  return num(load.reps) ? { component: "bar_load", exercise_id: lift.id, weight: load.weight, reps: load.reps, rir: load.rir } : null;
}

/** shortcut: English, like the app; in another language the weight has to come from a tool, or its plates be in the answer. */
const LOADING = /\b(bar|plates?|load\w*|weight\w*|heavy|kg|kilos?)\b/i;
/** The planned set of the one lift the lifter wants to load, when the answer gives its weight and no tool worked it out. */
function planned(said: string, reply: string, reads: readonly Read[], known: Known): ShowArgs | null {
  const id = LOADING.test(said) && reads.some((r) => r.name === "get_plan") ? only([...namedIn(said, known.lifts)]) : undefined;
  if (!id || !known.lifts.some((l) => l.id === id && l.barbell)) return null;
  const given = numbers(reply);
  const sets = known.sessions.flatMap((s) => s.exercises).find((e) => e.exerciseId === id && e.sets.some((s) => given.includes(s.weight!)))?.sets.filter((s) => given.includes(s.weight!));
  return sets?.[0] ? { component: "bar_load", exercise_id: id, weight: sets[0].weight, sets: sets.filter((s) => s.weight === sets[0]!.weight).length, reps: sets[0].reps } : null;
}

/** "21 hard sets", "about 10 sets". shortcut: English, like the app; another language gets no volume picture unless the model shows one. */
const SETS = /(\d+(?:[.,]\d+)?)\s+(?:\p{L}+\s+){0,2}sets?\b/giu;

/** The answer gives the hard sets of a muscle that a count of this turn has, whole or a week. */
function volume(reply: string, reads: readonly Read[]): ShowArgs | null {
  const given = [...reply.matchAll(SETS)].map((m) => value(m[1]!));
  const counts = (sets: unknown, days: number) => num(sets) && sets > 0 && given.some((n) => same(n, sets) || Math.abs(n - (sets / days) * 7) <= 0.5);
  for (const r of reads) {
    const days = r.name === "weekly_volume" && num((r.out as Row).days) ? ((r.out as Row).days as number) : 7;
    const hit =
      r.name === "weekly_volume" ? [...list(r.out, "muscles"), ...list(r.out, "groups")].some((m) => counts(m.sets, days))
      : r.name === "get_feedback" && list(r.out, "weekly_sets").some((m) => counts(m.sets_last_7_days, 7));
    if (hit) return { component: "volume", days: Math.min(84, Math.max(7, Math.round(days))) };
  }
  return null;
}

/**
 * A session of the plan that was read, by its name and `least` of its exercises or their sets; without a name by three
 * of them, in an answer that is about nothing else. The next one up wins when the answer names several.
 */
function session(reply: string, reads: readonly Read[], known: Known, least: number): ShowArgs | null {
  if (!reads.some((r) => r.name === "get_plan")) return null;
  // "Upper 1" of "Upper 1 - Heavy bench", unless another session starts the same or it is just a lift. With its capitals: "push" is also a word.
  const start = (s: PlanSession) => s.name.split(/\s+[-–—]\s+|[:(,]/)[0]!.trim();
  const own = (n: string) => n.length > 1 && !known.lifts.some((l) => [l.name, l.short].some((x) => x.toLowerCase() === n.toLowerCase()));
  const named = known.sessions.filter((s) => says(reply, s.name) && own(s.name) || (says(reply, start(s)) && own(start(s)) && known.sessions.every((x) => x === s || start(x) !== start(s))));
  const lifts = namedIn(reply, known.lifts);
  const told = (s: PlanSession) => s.exercises.filter((e) => lifts.has(e.exerciseId) || new RegExp(`(?<!\\d)${e.sets.length}\\s*[x×]\\s*${e.sets[0]?.reps}(?!\\d)`).test(reply)).length;
  const isNext = (s: PlanSession) => s.id === known.next;
  const s = named.length ? (only(named) ?? named.find(isNext)) : least === 1 ? known.sessions.find((x) => isNext(x) && told(x) >= 3) : undefined;
  return s && told(s) >= least ? { component: "session", session_id: s.id } : null;
}

/** The pictures for an answer that came without one, two at most. `said` is the message it answers. */
export function matchBlocks(said: string, reply: string, reads: readonly Read[], known: Known): ShowArgs[] {
  if (!reads.length || reads.some((r) => SAVING_TOOLS.includes(r.name))) return [];
  // A load is worked out from the estimated max, so an answer about the bar can name both.
  const lift = bar(said, reply, reads, known) ?? trend(said, reply, reads, known) ?? planned(said, reply, reads, known) ?? asked(said, reads, known);
  const first = [lift, volume(reply, reads)].filter((b) => b !== null);
  const next = session(reply, reads, known, first.length ? 2 : 1);
  return [...first, ...(next ? [next] : [])].slice(0, MAX_BLOCKS);
}
