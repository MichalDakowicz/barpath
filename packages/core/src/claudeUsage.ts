import { CLAUDE_COACH_MODEL } from "./claude";

/** This month (UTC) as `my_llm_usage()` reports it, in micro-dollars. */
export interface ClaudeUsage {
  cost: number;
  limit: number;
  /** The coach's model. */
  chat: number;
  /** Every other model: the planner. */
  plans: number;
}

const DOLLAR = 1_000_000;
export const CLAUDE_LIMIT_MIN = 1;
export const CLAUDE_LIMIT_MAX = 1000;

const micros = (v: unknown): number => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Error("bad usage");
  return v;
};

/** Throws on anything but the function's shape, so a broken answer never reads as "$0 spent". */
export function parseClaudeUsage(data: unknown): ClaudeUsage {
  const d = data as { cost_micros?: unknown; limit_micros?: unknown; models?: unknown } | null;
  if (!d || !Array.isArray(d.models)) throw new Error("bad usage");
  const usage = { cost: micros(d.cost_micros), limit: micros(d.limit_micros), chat: 0, plans: 0 };
  for (const m of d.models as { model?: unknown; cost_micros?: unknown }[]) usage[m.model === CLAUDE_COACH_MODEL ? "chat" : "plans"] += micros(m.cost_micros);
  return usage;
}

const CENT = DOLLAR / 100;

/** To the nearest cent, but an amount under the limit never rounds up to it: "$50 of $50" must only show when Claude is paused. */
function dollars(v: number, limit = Infinity): string {
  if (v > 0 && v < CENT) return "less than $0.01";
  const nearest = Math.round(v / CENT);
  const cents = v < limit && nearest * CENT >= limit ? Math.floor(v / CENT) : nearest;
  return `$${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}`;
}

const resetDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

/** The cost block's words and bar, the same on web and phone. */
export function claudeUsageView(u: ClaudeUsage, now = new Date()) {
  const spent = `${dollars(u.cost, u.limit)} of ${dollars(u.limit)} this month`;
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return {
    spent: spent.charAt(0).toUpperCase() + spent.slice(1),
    split: u.cost > 0 ? `Chat ${dollars(u.chat, u.limit)} · Plan work ${dollars(u.plans, u.limit)}` : null,
    /** 0 to 1. */
    fraction: u.limit > 0 ? Math.min(1, u.cost / u.limit) : 1,
    // The server refuses a new turn from this point on.
    paused: u.cost >= u.limit ? `Claude is paused until ${resetDay.format(next)} (00:00 UTC). Raise the limit to start it again.` : null,
  };
}

/** The limit as the input shows it. */
export const claudeLimitText = (u: ClaudeUsage) => String(u.limit / DOLLAR);

/** What the lifter typed, in dollars (a comma or a leading $ is fine), or why it cannot be saved. */
export function parseClaudeLimit(text: string): { usd: number } | { error: string } {
  const t = text.trim().replace(/^\$\s*/, "").replace(",", ".");
  const usd = /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
  if (usd >= CLAUDE_LIMIT_MIN && usd <= CLAUDE_LIMIT_MAX) return { usd };
  return { error: `Enter an amount from $${CLAUDE_LIMIT_MIN} to $${CLAUDE_LIMIT_MAX}.` };
}
