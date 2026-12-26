// Claude, called with the lifter's own Anthropic key: where the key may go, which models do the work
// and what a request costs. Address and models are fixed here; what is stored with a key is ignored.

export const CLAUDE_PROVIDER = "anthropic";
export const CLAUDE_BASE_URL = "https://api.anthropic.com";
/** Everyday chat. */
export const CLAUDE_COACH_MODEL = "claude-haiku-5-5";
/** Plan work. */
export const CLAUDE_PLANNER_MODEL = "claude-sonnet-5-6";

/** Tokens of one request as Anthropic bills them; `input` leaves out what was written to or read from the cache. */
export interface ClaudeTokens {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}

/** Micro-dollars for a million tokens (a dollar is 1,000,000). Cache writes are the 5-minute kind, the only one we use. */
type Price = ClaudeTokens;
const price = (input: number, cacheWrite: number, cacheRead: number, output: number): Price => ({ input, cacheWrite, cacheRead, output });

// https://platform.claude.com/docs/en/about-claude/pricing, checked 2026-12-26.
const HAIKU = price(100_000, 125_000, 10_000, 500_000);
const HAIKU_LONG = price(500_000, 625_000, 50_000, 2_500_000);
/** Haiku charges the higher price for the whole request once its prompt, cached parts included, passes this. */
const HAIKU_LONG_PROMPT = 100_000;
const SONNET = price(2_000_000, 2_500_000, 100_000, 10_000_000);
// Sonnet 5 can take over a request Sonnet 5.6 declined; only its cache reads cost more.
const SONNET_5 = price(2_000_000, 2_500_000, 200_000, 10_000_000);

/** What one request cost, in whole micro-dollars, rounded up. A model we have no price for counts as the dearest one, never as free. */
export function claudeCostMicros(model: string, t: ClaudeTokens): number {
  const p =
    model === CLAUDE_COACH_MODEL
      ? t.input + t.cacheWrite + t.cacheRead > HAIKU_LONG_PROMPT ? HAIKU_LONG : HAIKU
      : model === CLAUDE_PLANNER_MODEL || model === "claude-sonnet-5-5" ? SONNET : SONNET_5;
  return Math.ceil((t.input * p.input + t.cacheWrite * p.cacheWrite + t.cacheRead * p.cacheRead + t.output * p.output) / 1_000_000);
}
