import { dayLabel, kg } from "../format";
import type { Muscle } from "../muscles";
import type { Point } from "../progress";

// What the coach shows under a message. The model only names a component and its ids; the server fills it in
// from the lifter's data (showBlock.ts) and saves it with the message, so an old chat shows what was true then.

/** At most this many in one turn. */
export const MAX_BLOCKS = 2;
/** Characters of JSON for one. The database takes 48 000 bytes for a message, which two of these never reach. */
export const MAX_BLOCK_JSON = 6_000;
export const BLOCK_VERSION = 1;

/** Any block, also one that a newer server made. */
export interface ChatBlock {
  id: string;
  v: number;
  component: string;
  /** One line with its numbers: for a screen reader, the model and an app that does not know the component. */
  text: string;
}

export interface LiftTrendBlock extends ChatBlock {
  component: "lift_trend";
  exerciseId: string;
  name: string;
  /** Best e1RM of each day, oldest first, two or more. */
  points: Point[];
  prDays: string[];
  now: number;
  /** Over `weeks`; null when the lift has too short a history for one. */
  change: number | null;
  weeks: number;
  /** The last day it was done, when that is long ago. */
  since: string | null;
}

export interface BarLoadBlock extends ChatBlock {
  component: "bar_load";
  name: string;
  weight: number;
  sets: number | null;
  reps: number;
  perSide: number[];
  /** False when the plates only come close. */
  exact: boolean;
}

export interface SessionBlock extends ChatBlock {
  component: "session";
  planId: string;
  sessionId: string;
  name: string;
  /** The plan, and where its cycle is. */
  plan: string;
  /** 0-based week of the cycle the loads are for. */
  week: number | null;
  exercises: { name: string; sets: string }[];
  weightNote: string | null;
}

export interface VolumeBlock extends ChatBlock {
  component: "volume";
  days: number;
  /** Hard sets a week against the range that works. */
  muscles: { muscle: Muscle; label: string; sets: number; min: number; max: number }[];
  /** Muscles with no set at all. */
  none: string[];
}

export type DrawnBlock = LiftTrendBlock | BarLoadBlock | SessionBlock | VolumeBlock;

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const orNull = (v: unknown, ok: (x: unknown) => boolean) => v === null || ok(v);
const str = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const day = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v));
const list = (v: unknown, ok: (x: Raw) => boolean, min = 0) => Array.isArray(v) && v.length >= min && v.every((x) => isObj(x) && ok(x));
const all = (v: unknown, ok: (x: unknown) => boolean) => Array.isArray(v) && v.every(ok);

const SHAPES: Record<DrawnBlock["component"], (b: Raw) => boolean> = {
  lift_trend: (b) =>
    str(b.exerciseId) && str(b.name) && num(b.now) && orNull(b.change, num) && num(b.weeks) && orNull(b.since, day) && all(b.prDays, day) && list(b.points, (p) => day(p.day) && num(p.value), 2),
  bar_load: (b) => str(b.name) && num(b.weight) && orNull(b.sets, num) && num(b.reps) && all(b.perSide, num) && typeof b.exact === "boolean",
  session: (b) =>
    str(b.planId) && str(b.sessionId) && str(b.name) && str(b.plan) && orNull(b.week, num) && orNull(b.weightNote, str) && list(b.exercises, (e) => str(e.name) && str(e.sets), 1),
  volume: (b) => num(b.days) && all(b.none, str) && list(b.muscles, (m) => str(m.muscle) && str(m.label) && num(m.sets) && num(m.min) && num(m.max), 1),
};

const isBlock = (v: unknown): v is ChatBlock => isObj(v) && str(v.id) && num(v.v) && str(v.component) && str(v.text);

/** The blocks of a saved message; older rows have none. */
export const readBlocks = (v: unknown): ChatBlock[] => (Array.isArray(v) ? v.filter(isBlock).slice(0, MAX_BLOCKS) : []);

/** The block with all it takes to draw it; null for one this app does not know, which then shows its text. */
export function drawnBlock(b: ChatBlock): DrawnBlock | null {
  if (b.v !== BLOCK_VERSION || !Object.hasOwn(SHAPES, b.component)) return null;
  return SHAPES[b.component as DrawnBlock["component"]](b as unknown as Raw) ? (b as DrawnBlock) : null;
}

/** A block and the bubble of the reply it stands under, 0 for the first. */
export interface PlacedBlock {
  at: number;
  block: ChatBlock;
}

/** Blocks a client sends back with the part of a reply it saw. What cannot be drawn is left out. */
export const readPlaced = (v: unknown): PlacedBlock[] =>
  (Array.isArray(v) ? v : [])
    .filter((p): p is PlacedBlock => isObj(p) && Number.isInteger(p.at) && isBlock(p.block) && drawnBlock(p.block) !== null && JSON.stringify(p.block).length <= MAX_BLOCK_JSON)
    .slice(0, MAX_BLOCKS);

/** The blocks under bubble `i`. `last`: no bubble comes after it, so it takes those meant for one that never came. */
export const blocksUnder = (placed: readonly PlacedBlock[], i: number, last = false): ChatBlock[] => placed.filter((p) => p.at === i || (last && p.at > i)).map((p) => p.block);

/** The same as a field of a message, which is left out when there is nothing. */
export function withBlocks(blocks: ChatBlock[]): { blocks?: ChatBlock[] } {
  return blocks.length ? { blocks } : {};
}

/** The words on a lift trend. Only a real gain gets the sticker. */
export function trendWords(b: LiftTrendBlock): { label: string; gain: string | null; change: string | null } {
  const over = `in ${b.weeks} weeks`;
  return {
    label: b.since ? `Estimated max, ${dayLabel(b.since)}` : "Estimated max now",
    gain: b.change !== null && b.change > 0 ? `+${kg(b.change)} kg` : null,
    change: b.change === null ? null : b.change > 0 ? over : b.change < 0 ? `−${kg(-b.change)} kg ${over}` : `No change ${over}`,
  };
}

/** Where a muscle's sets are against its range, and both as shares of the longest row. */
export function volumeRows(b: VolumeBlock) {
  const longest = Math.max(...b.muscles.flatMap((m) => [m.sets, m.max]), 1);
  return b.muscles.map((m) => ({
    ...m,
    state: m.sets < m.min ? ("under" as const) : m.sets > m.max ? ("over" as const) : ("in" as const),
    from: (m.min / longest) * 100,
    to: (m.max / longest) * 100,
    done: (m.sets / longest) * 100,
  }));
}

export const volumeTitle = (b: VolumeBlock): string => (b.days === 7 ? "Hard sets, last 7 days" : `Hard sets a week, last ${b.days} days`);

/** What an earlier block showed, in a few words, for the model: its numbers may be old by now. */
export function blockAbout(b: ChatBlock): string {
  const d = drawnBlock(b);
  switch (d?.component) {
    case "lift_trend":
      return `${d.name} trend`;
    case "bar_load":
      return `${d.name} on the bar`;
    case "session":
      return `session ${d.name}`;
    case "volume":
      return "weekly sets per muscle";
    default:
      return "a picture";
  }
}
