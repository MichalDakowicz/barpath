import { describe, expect, it } from "vitest";
import { liveHint, startHint } from "./hints";
import type { LoggedSet } from "./pr";

const set = (weight: number, reps: number, rpe?: number, extra: Partial<LoggedSet> = {}): LoggedSet => ({ exerciseId: "squat", weight, reps, rpe, at: "2026-11-01T10:00:00Z", ...extra });
const ctx = { scale: "rpe" as const, bar: 20 };

describe("startHint", () => {
  it("raises after an easy session", () => {
    const h = startHint([set(100, 5, 6)], 100, ctx);
    expect(h?.weight).toBe(105);
    expect(h?.text).toBe("Last time 100 × 5 at RPE 6: up 5% → 105 kg");
  });
  it("uses the heaviest work set and ignores warm-ups and sets without effort", () => {
    const h = startHint([set(60, 5, 5, { kind: "warmup" }), set(100, 5, 9.5), set(80, 8)], 100, ctx);
    expect(h?.weight).toBe(95);
    expect(h?.text).toMatch(/down 5%/);
  });
  it("says nothing when the prefill already matches or no effort was logged", () => {
    expect(startHint([set(100, 5, 9)], 100, ctx)).toBeNull();
    expect(startHint([set(100, 5)], 100, ctx)).toBeNull();
    expect(startHint([], 100, ctx)).toBeNull();
  });
  it("speaks RIR when that is the user's scale", () => {
    expect(startHint([set(100, 5, 6)], 100, { ...ctx, scale: "rir" })?.text).toMatch(/4 RIR/);
  });
});

describe("liveHint", () => {
  it("adds weight after a set that felt much easier than planned", () => {
    const h = liveHint(set(100, 5, 6), 2, 100, ctx);
    expect(h?.weight).toBe(105);
    expect(h?.text).toMatch(/lighter than planned/);
  });
  it("takes weight off after a grinder", () => {
    expect(liveHint(set(100, 5, 10), 2, 100, ctx)?.weight).toBe(95);
  });
  it("leaves sets near the target alone, and needs a target and an effort", () => {
    expect(liveHint(set(100, 5, 8), 2, 100, ctx)).toBeNull();
    expect(liveHint(set(100, 5, 6), undefined, 100, ctx)).toBeNull();
    expect(liveHint(set(100, 5), 2, 100, ctx)).toBeNull();
    expect(liveHint(set(60, 5, 4, { kind: "warmup" }), 2, 100, ctx)).toBeNull();
  });
});
