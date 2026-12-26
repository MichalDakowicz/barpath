import { describe, expect, it } from "vitest";
import { claudeUsageView, parseClaudeLimit, parseClaudeUsage, type ClaudeUsage } from "./claudeUsage";

const now = new Date("2026-12-26T12:00:00Z");
const usage = (cost: number, limit = 50_000_000): ClaudeUsage => ({ cost, limit, chat: cost, plans: 0 });

describe("parseClaudeUsage", () => {
  it("counts the coach's model as chat and every other model as plan work", () => {
    const u = parseClaudeUsage({
      cost_micros: 1_240_000,
      limit_micros: 50_000_000,
      models: [
        { model: "claude-sonnet-5-6", cost_micros: 840_000 },
        { model: "claude-haiku-5-5", cost_micros: 400_000 },
      ],
    });
    expect(u).toMatchObject({ chat: 400_000, plans: 840_000 });
    expect(claudeUsageView(u, now)).toMatchObject({ spent: "$1.24 of $50 this month", split: "Chat $0.40 · Plan work $0.84", paused: null });
  });

  it("refuses a broken answer instead of showing it as nothing spent", () => {
    for (const bad of [null, {}, { cost_micros: "5", limit_micros: 1, models: [] }]) expect(() => parseClaudeUsage(bad)).toThrow();
  });
});

describe("claudeUsageView", () => {
  it("shows nothing spent as $0 with no split", () => {
    expect(claudeUsageView(usage(0), now)).toMatchObject({ spent: "$0 of $50 this month", split: null, fraction: 0, paused: null });
  });

  it("does not show a real cost under a cent as $0", () => {
    expect(claudeUsageView(usage(400), now).spent).toBe("Less than $0.01 of $50 this month");
  });

  // Bug: $0.3479 shows as $0.34, less than what was spent.
  it("rounds to the nearest cent", () => {
    expect(claudeUsageView(usage(347_900), now).spent).toBe("$0.35 of $50 this month");
  });

  it("does not round up to the limit while the coach still answers", () => {
    expect(claudeUsageView(usage(49_999_000), now)).toMatchObject({ spent: "$49.99 of $50 this month", paused: null });
  });

  // Bug: "The coach is paused" sends a lifter with a second provider away, while that one still answers.
  it("says until when Claude is paused at the limit, and keeps the bar full past it", () => {
    expect(claudeUsageView(usage(50_000_000), now).paused).toContain("Claude is paused until 1 January (00:00 UTC)");
    expect(claudeUsageView(usage(60_000_000), now)).toMatchObject({ fraction: 1, spent: "$60 of $50 this month" });
  });
});

describe("parseClaudeLimit", () => {
  it("takes what a phone keyboard gives: a comma, a dollar sign, spaces", () => {
    expect(parseClaudeLimit(" $12,50 ")).toEqual({ usd: 12.5 });
    expect(parseClaudeLimit("1000")).toEqual({ usd: 1000 });
    expect(parseClaudeLimit("1")).toEqual({ usd: 1 });
  });

  it("refuses what the server would refuse or what Number() would read wrongly", () => {
    for (const bad of ["", "0", "0.99", "1000.01", "-5", "1e3", "0x10", "1,000", "50 dollars"]) expect(parseClaudeLimit(bad)).toHaveProperty("error");
  });
});
