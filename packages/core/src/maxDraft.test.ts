import { describe, expect, it } from "vitest";
import { answerDraft, draftAnswer, draftState } from "./maxDraft";

describe("draftAnswer", () => {
  it("reads a 1RM and a weight x reps, converting RIR to RPE", () => {
    expect(draftAnswer({ mode: "1rm", weight: 140 }, "rpe")).toEqual({ kind: "1rm", weight: 140 });
    expect(draftAnswer({ mode: "reps", weight: 100, reps: 5, effort: 8 }, "rpe")).toEqual({ kind: "reps", weight: 100, reps: 5, rpe: 8 });
    expect(draftAnswer({ mode: "reps", weight: 100, reps: 5, effort: 2 }, "rir")).toEqual({ kind: "reps", weight: 100, reps: 5, rpe: 8 });
    expect(draftAnswer({ mode: "unknown" }, "rpe")).toEqual({ kind: "unknown" });
  });

  it("rejects incomplete, out-of-range and NaN input", () => {
    expect(draftAnswer({}, "rpe")).toBeUndefined();
    expect(draftAnswer({ mode: "reps", weight: 100 }, "rpe")).toBeUndefined();
    expect(draftAnswer({ mode: "reps", weight: 100, reps: NaN }, "rpe")).toBeUndefined();
    expect(draftAnswer({ mode: "reps", weight: 100, reps: 5, effort: NaN }, "rpe")).toBeUndefined();
    expect(draftAnswer({ mode: "reps", weight: 100, reps: 5, effort: 1.3 }, "rir")).toBeUndefined();
    expect(draftAnswer({ mode: "1rm", weight: NaN }, "rpe")).toBeUndefined();
  });
});

describe("draftState", () => {
  it("tells empty, valid and incomplete rows apart", () => {
    expect(draftState({}, "rpe")).toBe("empty");
    expect(draftState({ mode: "unknown" }, "rpe")).toBe("valid");
    expect(draftState({ mode: "1rm", weight: 100 }, "rpe")).toBe("valid");
    expect(draftState({ mode: "reps", weight: 100 }, "rpe")).toBe("incomplete");
  });
});

describe("answerDraft", () => {
  it("round-trips an answer", () => {
    const a = { kind: "reps" as const, weight: 100, reps: 5, rpe: 8 };
    expect(draftAnswer(answerDraft(a, "rir"), "rir")).toEqual(a);
    expect(answerDraft(undefined, "rpe")).toEqual({});
  });
});
