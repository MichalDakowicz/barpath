import { describe, expect, it } from "vitest";
import { localDay, prEntry, prOutcome, type LoggedSet, type PrEntryInput } from "./index";

const NOW = new Date(2026, 10, 5, 18, 30);
const base: PrEntryInput = { exerciseId: "squat", weight: 140, reps: 1, scale: "rpe", day: "2026-11-05" };

describe("prEntry", () => {
  it("builds a set for today at the current time", () => {
    const r = prEntry(base, NOW);
    expect(r).toEqual({ ok: true, set: { exerciseId: "squat", weight: 140, reps: 1, at: NOW.toISOString() } });
  });

  it("puts an earlier day at local noon", () => {
    const r = prEntry({ ...base, day: "2025-03-01" }, NOW);
    expect(r.ok && localDay(new Date(r.set.at))).toBe("2025-03-01");
    expect(r.ok && new Date(r.set.at).getHours()).toBe(12);
  });

  it("converts RIR to RPE and keeps RPE as is", () => {
    const rir = prEntry({ ...base, effort: 2, scale: "rir" }, NOW);
    expect(rir.ok && rir.set.rpe).toBe(8);
    const rpe = prEntry({ ...base, effort: 8.5 }, NOW);
    expect(rpe.ok && rpe.set.rpe).toBe(8.5);
  });

  it("rejects bad input", () => {
    const bad = (p: Partial<PrEntryInput>) => prEntry({ ...base, ...p }, NOW).ok;
    expect(bad({ exerciseId: "nope" })).toBe(false);
    expect(bad({ weight: undefined })).toBe(false);
    expect(bad({ weight: 0 })).toBe(false);
    expect(bad({ reps: 2.5 })).toBe(false);
    expect(bad({ reps: 0 })).toBe(false);
    expect(bad({ effort: 4 })).toBe(false);
    expect(bad({ effort: 8.3 })).toBe(false);
    expect(bad({ effort: 6, scale: "rir" })).toBe(false);
    expect(bad({ day: "2026-11-06" })).toBe(false);
    expect(bad({ day: "2026-02-30" })).toBe(false);
    expect(bad({ day: "5.11.2026" })).toBe(false);
  });
});

describe("prOutcome", () => {
  const s = (at: string, weight: number, reps = 5): LoggedSet => ({ exerciseId: "squat", weight, reps, at });
  const log = [s("2026-01-01T10:00:00Z", 100), s("2026-02-01T10:00:00Z", 110)];

  it("lists the records a set beats", () => {
    const set = s("2026-03-01T10:00:00Z", 115);
    expect(prOutcome([...log, set], set)).toEqual({ kind: "pr", lines: ["5-rep PR · 115 kg · was 110", "e1RM · 134 kg · was 128.5"] });
  });

  it("calls a first set at a rep count a baseline and a weaker one nothing", () => {
    expect(prOutcome(log, s("2026-03-01T10:00:00Z", 60, 8))).toEqual({ kind: "baseline" });
    expect(prOutcome(log, s("2026-03-01T10:00:00Z", 90))).toEqual({ kind: "none" });
  });

  it("only compares with sets done before it", () => {
    expect(prOutcome(log, s("2025-12-01T10:00:00Z", 105))).toEqual({ kind: "baseline" });
  });
});
