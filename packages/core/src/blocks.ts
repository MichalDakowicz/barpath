import { isoWeekday, type Plan, type Workout } from "./plan";

// Strength blocks: the plan's sessions are the weekly template, and each week of the cycle
// changes their sets, reps, RIR and loads by fixed rules. Nothing here is stored per week.

export type BlockKind = "accumulation" | "deload" | "intensification" | "realization" | "test";

export interface PlanBlock {
  id: string;
  kind: BlockKind;
  weeks: number;
}

export const BLOCK_WEEKS_MIN = 1;
export const BLOCK_WEEKS_MAX = 8;

export const BLOCK_LABEL: Record<BlockKind, string> = {
  accumulation: "Accumulation",
  deload: "Deload",
  intensification: "Intensification",
  realization: "Realization",
  test: "Test",
};

export const STRENGTH_CYCLE: readonly { kind: BlockKind; weeks: number }[] = [
  { kind: "accumulation", weeks: 4 },
  { kind: "deload", weeks: 1 },
  { kind: "intensification", weeks: 3 },
  { kind: "realization", weeks: 1 },
  { kind: "test", weeks: 1 },
  { kind: "deload", weeks: 1 },
];

export const strengthCycle = (newId: () => string): PlanBlock[] => STRENGTH_CYCLE.map((b) => ({ ...b, id: newId() }));

export const isBlockKind = (v: unknown): v is BlockKind => typeof v === "string" && Object.hasOwn(BLOCK_LABEL, v);

export const clampWeeks = (weeks: number) => Math.min(BLOCK_WEEKS_MAX, Math.max(BLOCK_WEEKS_MIN, Math.round(weeks)));

export const setBlockWeeks = (blocks: readonly PlanBlock[], id: string, weeks: number): PlanBlock[] =>
  blocks.map((b) => (b.id === id ? { ...b, weeks: clampWeeks(weeks) } : b));

export const cycleWeeks = (blocks: readonly PlanBlock[]) => blocks.reduce((n, b) => n + b.weeks, 0);

export interface BlockWeek {
  blockIndex: number;
  block: PlanBlock;
  /** 0-based week within the block. */
  week: number;
}

/** The block and week at a 0-based week of the cycle (wraps past the end); null without blocks. */
export function weekAt(blocks: readonly PlanBlock[], cycleWeek: number): BlockWeek | null {
  const total = cycleWeeks(blocks);
  if (total <= 0) return null;
  let left = ((cycleWeek % total) + total) % total;
  for (const [blockIndex, block] of blocks.entries()) {
    if (left < block.weeks) return { blockIndex, block, week: left };
    left -= block.weeks;
  }
  return null;
}

export interface CyclePosition extends BlockWeek {
  /** Length of the current block in weeks. */
  weeks: number;
  /** 0-based week of the cycle. */
  cycleWeek: number;
  totalWeeks: number;
  /** 1-based; the cycle repeats after its last block. */
  cycle: number;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const MAX_BLOCKS = 12;

/** Blocks read from untrusted input (a coach proposal, an import); anything malformed means no blocks. */
export function parseBlocks(input: unknown): PlanBlock[] {
  if (!Array.isArray(input) || input.length > MAX_BLOCKS) return [];
  const ok = input.every((b) => isObj(b) && typeof b.id === "string" && !!b.id && isBlockKind(b.kind) && Number.isInteger(b.weeks) && (b.weeks as number) >= BLOCK_WEEKS_MIN && (b.weeks as number) <= BLOCK_WEEKS_MAX);
  if (!ok || new Set(input.map((b) => b.id)).size !== input.length) return [];
  return input.map((b) => ({ id: b.id, kind: b.kind, weeks: b.weeks }));
}

/** Local midnight of the Monday of `d`'s week. */
export const weekStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - (isoWeekday(d) - 1)).getTime();

/**
 * Where the next session falls in the plan's cycle; null when the plan has no blocks. The cycle
 * moves by calendar weeks (Monday start): each earlier week with a finished workout of this plan
 * since the cycle began counts once, so all sessions of a week share a prescription and a week
 * off pauses the cycle.
 */
export function cyclePosition(plan: Plan, workouts: readonly Workout[], now = new Date()): CyclePosition | null {
  const blocks = plan.blocks ?? [];
  const totalWeeks = cycleWeeks(blocks);
  if (totalWeeks <= 0) return null;
  const from = plan.cycleStart ? Date.parse(plan.cycleStart) : -Infinity;
  const weeks = new Set<number>();
  for (const w of workouts) {
    if (w.planId === plan.id && w.endedAt && Date.parse(w.startedAt) >= from) weeks.add(weekStart(new Date(w.startedAt)));
  }
  const current = weekStart(now);
  const weeksDone = [...weeks].filter((t) => t < current).length;
  const at = weekAt(blocks, weeksDone);
  if (!at) return null;
  return { ...at, weeks: at.block.weeks, cycleWeek: weeksDone % totalWeeks, totalWeeks, cycle: Math.floor(weeksDone / totalWeeks) + 1 };
}

/**
 * How many weeks the stepper may set for a block: blocks already passed are fixed, and the
 * current one can't shrink under the week you are in.
 */
export function blockWeeksRange(at: CyclePosition | null, index: number, block: PlanBlock): { min: number; max: number } {
  if (at && index < at.blockIndex) return { min: block.weeks, max: block.weeks };
  return { min: at?.blockIndex === index ? Math.max(BLOCK_WEEKS_MIN, at.week + 1) : BLOCK_WEEKS_MIN, max: BLOCK_WEEKS_MAX };
}
