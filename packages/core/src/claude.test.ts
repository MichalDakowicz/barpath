import { describe, expect, it } from "vitest";
import { claudeCostMicros } from "./claude";

const M = 1_000_000;
const none = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };

describe("claudeCostMicros", () => {
  // Bug: a wrong rate or two swapped columns, so the month's cost and the limit are off for every lifter.
  it("prices each kind of token at the list price", () => {
    const sonnet = (t: object) => claudeCostMicros("claude-sonnet-5-6", { ...none, ...t });
    expect([sonnet({ input: M }), sonnet({ cacheWrite: M }), sonnet({ cacheRead: M }), sonnet({ output: M })]).toEqual([2 * M, 2.5 * M, 0.1 * M, 10 * M]);
    const haiku = (t: object) => claudeCostMicros("claude-haiku-5-5", { ...none, ...t });
    expect([haiku({ input: 100_000 }), haiku({ cacheWrite: 100_000 }), haiku({ cacheRead: 100_000 }), haiku({ output: M })]).toEqual([10_000, 12_500, 1_000, 500_000]);
  });

  // Bug: the threshold only looks at uncached input, so a long cached prompt is booked at a fifth of its price.
  it("charges Haiku's higher rate for the whole request when the prompt with its cache passes 100K", () => {
    expect(claudeCostMicros("claude-haiku-5-5", { input: 1, cacheWrite: 0, cacheRead: 100_000, output: 1000 })).toBe(Math.ceil(0.5 + 5_000 + 2_500));
    expect(claudeCostMicros("claude-haiku-5-5", { input: 0, cacheWrite: 0, cacheRead: 100_000, output: 1000 })).toBe(1_500);
  });

  // Bug: a fraction reaches the bigint column and the insert fails, or an unknown model runs for free past the limit.
  it("returns whole micro-dollars and never prices a model it does not know at zero", () => {
    expect(claudeCostMicros("claude-haiku-5-5", { ...none, input: 1 })).toBe(1);
    expect(claudeCostMicros("claude-next", { ...none, input: M })).toBe(2 * M);
  });
});
