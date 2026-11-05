import { describe, expect, it } from "vitest";
import { localDay, prDraft, prEntry, prOutcome, type LoggedSet, type PrEntryInput } from "./index";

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
  const w = (at: string, weight: number, reps = 5): LoggedSet => ({ exerciseId: "squat", weight, reps, at, workoutId: "w" });
  const own = (at: string, weight: number, reps = 5): LoggedSet => ({ exerciseId: "squat", weight, reps, at });
  const log = [w("2026-01-01T10:00:00Z", 100), w("2026-02-01T10:00:00Z", 110)];

  it("lists the records a set beats", () => {
    const set = own("2026-03-01T10:00:00Z", 115);
    expect(prOutcome([...log, set], set)).toEqual({ kind: "pr", lines: ["5-rep PR · 115 kg · was 110", "e1RM · 134 kg · was 128.5"] });
  });

  it("counts a lift logged on its own as a record even with nothing to beat", () => {
    expect(prOutcome([], own("2026-04-24T10:00:00Z", 175, 1))).toEqual({ kind: "pr", lines: ["1RM · 175 kg", "e1RM · 175 kg"] });
    expect(prOutcome(log, own("2025-12-01T10:00:00Z", 105)).kind).toBe("pr");
  });

  it("says nothing when the set beats no record", () => {
    expect(prOutcome(log, own("2026-03-01T10:00:00Z", 90))).toEqual({ kind: "none" });
  });
});

describe("editing an entry", () => {
  const set: LoggedSet = { exerciseId: "squat", weight: 150, reps: 2, rpe: 8, at: "2026-10-24T15:30:00.000Z", bodyweight: 84, plates: [20, 20, 20, 5] };

  it("fills the form from a set, effort in the user's scale", () => {
    expect(prDraft(set, "bench", "rir")).toMatchObject({ exerciseId: "squat", weight: "150", reps: "2", effort: "2", bodyweight: "84", video: "", plates: [20, 20, 20, 5] });
    expect(prDraft(null, "bench", "rpe", NOW)).toMatchObject({ exerciseId: "bench", reps: "1", day: "2026-11-05", plates: [] });
  });

  it("keeps the original time while the day is unchanged", () => {
    const day = localDay(new Date(set.at));
    const same = prEntry({ ...base, day, keepAt: set.at }, NOW);
    expect(same.ok && same.set.at).toBe(set.at);
    const moved = prEntry({ ...base, day: "2026-10-01", keepAt: set.at }, NOW);
    expect(moved.ok && moved.set.at).not.toBe(set.at);
  });
});
