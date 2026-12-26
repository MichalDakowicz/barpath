import { describe, expect, it } from "vitest";
import { e1rm } from "../e1rm";
import { exerciseLookup } from "../exercises";
import type { LoggedSet } from "../pr";
import { calcE1rm, calcLoad, calcPlates, weeklyVolume } from "./calc";
import { clearanceIn, openStopSigns } from "./healthNote";
import { COACH_PROMPT_VERSION, coachSystemPrompt } from "./prompt";
import { BadToolArgs, CALC_TOOLS, runCalcTool } from "./tools";

const ctx = { sets: [] as LoggedSet[], bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25].map((kg) => ({ kg, count: 20 })), now: new Date("2026-11-10T12:00:00Z"), lookup: exerciseLookup([]) };

describe("calcE1rm / calcLoad", () => {
  it("matches core e1rm, rir turned into rpe", () => {
    expect(calcE1rm({ weight: 100, reps: 5 }).e1rm).toBe(Math.round(e1rm(100, 5) * 10) / 10);
    expect(calcE1rm({ weight: 100, reps: 5, rir: 2 }).e1rm).toBe(Math.round(e1rm(100, 5, 8) * 10) / 10);
  });
  it("rounds to 2.5 kg without a bar and to plates with one", () => {
    expect(calcLoad({ e1rm: 140, reps: 5, rir: 2 }).weight % 2.5).toBe(0);
    const w = calcLoad({ e1rm: 140, reps: 5, rir: 2, bar: 20, plates: ctx.plates });
    expect(w.perSide).toBeDefined();
    expect(w.weight).toBeLessThanOrEqual(140 / (1 + 7 / 30));
  });
  // Bug: the tools round the e1RM of 85 x 5 at 2 RIR (104.833) down, so the load for the same set came out at 82.5.
  it("gives a lifted set back from its own rounded e1RM, and never one plate more than the formula", () => {
    const load = (e: number) => calcLoad({ e1rm: e, reps: 5, rir: 2, bar: 20, plates: ctx.plates }).weight;
    expect([104.83, 104.8, 104.7].map(load)).toEqual([85, 85, 82.5]);
    for (let weight = 40; weight <= 250; weight += 2.5)
      for (let reps = 1; reps <= 10; reps++)
        for (let rir = 0; rir <= 4; rir += 0.5)
          expect(calcLoad({ ...calcE1rm({ weight, reps, rir }), reps, rir, bar: 20, plates: ctx.plates }).weight).toBe(weight);
  });
});

describe("calcPlates", () => {
  it("says when the weight is not exact", () => {
    expect(calcPlates({ weight: 100 })).toMatchObject({ total: 100, exact: true, perSide: [25, 15] });
    expect(calcPlates({ weight: 101 }).exact).toBe(false);
  });
});

describe("weeklyVolume", () => {
  const lookup = exerciseLookup([{ id: "x1", name: "Curl", short: "curl", accent: "pink", barbell: false, rest: 90, muscles: ["biceps"] }]);
  const at = (d: string) => `2026-11-${d}T10:00:00Z`;
  const s = (id: string, day: string, extra: Partial<LoggedSet> = {}): LoggedSet => ({ exerciseId: id, weight: 50, reps: 8, at: at(day), ...extra });
  it("counts work sets in the window only, by primary muscle", () => {
    const out = weeklyVolume([s("x1", "09"), s("x1", "09"), s("x1", "09", { kind: "warmup" }), s("x1", "09", { skipped: true }), s("x1", "01")], at("03"), at("11"), lookup);
    expect(out).toEqual([{ muscle: "biceps", sets: 2 }]);
  });
  // Bug: the starter lifts have no muscles in code, so squat and bench were counted as "unknown".
  it("counts the starter lifts under the library's muscle names", () => {
    const out = weeklyVolume([s("squat", "09"), s("squat", "09"), s("bench", "09"), s("nope", "09")], at("03"), at("11"), lookup);
    expect(out).toEqual([{ muscle: "quadriceps", sets: 2 }, { muscle: "chest", sets: 1 }, { muscle: "unknown", sets: 1 }]);
  });
});

describe("runCalcTool", () => {
  it("runs known tools and ignores unknown names", () => {
    expect(runCalcTool("calc_e1rm", { weight: 100, reps: 5 }, ctx)).toEqual({ e1rm: 116.7 });
    expect(runCalcTool("get_history", {}, ctx)).toBeNull();
  });
  it("rejects bad arguments", () => {
    expect(() => runCalcTool("calc_e1rm", { weight: -1, reps: 5 }, ctx)).toThrow(BadToolArgs);
    expect(() => runCalcTool("weekly_volume", { days: 500 }, ctx)).toThrow(BadToolArgs);
  });
  it("has a spec for every calc tool", () => {
    for (const t of CALC_TOOLS) expect(runCalcTool(t.name, t.name === "weekly_volume" ? {} : { weight: 100, reps: 5, e1rm: 120 }, ctx)).not.toBeNull();
  });
});

describe("coachSystemPrompt", () => {
  const day = "2026-12-26";
  it("carries the tone block and the version", () => {
    expect(coachSystemPrompt("buddy", day)).toMatch(/training buddy/);
    expect(coachSystemPrompt("professional", day)).toMatch(/No hype/);
    expect(coachSystemPrompt("buddy", day)).toContain(`v${COACH_PROMPT_VERSION}`);
  });
  // Bug: the chat is cleared and the coach plans on, although a stop sign nobody cleared is in the notes; or it never lets go of one.
  it("carries the stop signs since the last clearance, whichever provider answers", () => {
    const notes = ["Stop sign (2026-12-25): tight chest on stairs", "Likes to stop at eight", "Cleared (2026-11-02): knee is fine", "Stop sign (2026-11-01): knee locks"].map((note) => ({ note }));
    expect(openStopSigns(notes)).toEqual([notes[0]]);
    expect(openStopSigns([{ note: "Cleared (2026-12-26): doctor said yes" }, ...notes])).toEqual([]);
    expect(coachSystemPrompt("buddy", day, openStopSigns(notes).map((n) => n.note))).toContain("tight chest on stairs");
    // Bug: "only train if your doctor is fine with it", days after the lifter said that the doctor is.
    const cleared = { note: "Cleared (2026-12-26): doctor said yes" };
    expect([clearanceIn(notes), clearanceIn([cleared, ...notes]), clearanceIn([])]).toEqual([undefined, cleared, undefined]);
    expect(coachSystemPrompt("buddy", day, [], cleared.note)).toContain("doctor said yes\nThat settled every stop sign before it.");
  });
  it("teaches bubbles, interruptions and replies", () => {
    const p = coachSystemPrompt("buddy", day);
    expect(COACH_PROMPT_VERSION).toBe(11);
    expect(p).toContain("only ||| between bubbles");
    expect(p).toContain("[interrupted by the lifter]");
    expect(p).toContain("(replying to your earlier message");
  });
  it("tells the model to use tools for numbers", () => expect(coachSystemPrompt("buddy", day)).toMatch(/calc_load/));
});

import { exerciseIdsIn, parseSessions } from "./change";
import { COACH_TOOLS } from "./tools";

describe("parseSessions", () => {
  const ok = [{ id: "s1", name: " Push ", exercises: [{ exerciseId: "bench", rest: 120, sets: [{ reps: 5, weight: 100, rir: 2, kind: "normal", junk: 1 }, { reps: 8, kind: "warmup" }] }] }];
  it("cleans a valid proposal", () => {
    const out = parseSessions(ok);
    expect(out).toEqual({ sessions: [{ id: "s1", name: "Push", exercises: [{ exerciseId: "bench", rest: 120, sets: [{ reps: 5, weight: 100, rir: 2 }, { reps: 8, kind: "warmup" }] }] }] });
    expect(exerciseIdsIn("sessions" in out ? out.sessions : [])).toEqual(["bench"]);
  });
  it.each([
    [[], /sessions must be/],
    [[{ id: "a", name: "", exercises: [] }], /needs an id and a name/],
    [[{ id: "a", name: "A", exercises: [{ exerciseId: "x", sets: [] }] }], /sets must be/],
    [[{ id: "a", name: "A", exercises: [{ exerciseId: "x", sets: [{ reps: 0 }] }] }], /reps/],
    [[{ id: "a", name: "A", exercises: [{ exerciseId: "x", sets: [{ reps: 5, kind: "wat" }] }] }], /kind/],
    [[{ id: "a", name: "A", exercises: [] }, { id: "a", name: "B", exercises: [] }], /unique/],
  ])("rejects %j", (input, msg) => {
    const out = parseSessions(input);
    expect("error" in out && out.error).toMatch(msg);
  });
});

import { newPlanOf } from "./change";

describe("newPlanOf", () => {
  const sessions = [{ id: "a", name: "A", exercises: [{ exerciseId: "squat", sets: [{ reps: 5 }] }] }];
  it("reads a proposal for a new plan and rejects anything else", () => {
    expect(newPlanOf({ name: "P", trainingDays: [1, 3], sessions })).toEqual({ name: "P", trainingDays: [1, 3], sessions, blocks: [] });
    expect(newPlanOf(sessions)).toBeNull();
    const blocks = [{ id: "b1", kind: "accumulation", weeks: 4 }, { id: "b2", kind: "deload", weeks: 1 }];
    expect(newPlanOf({ name: "P", trainingDays: [1], sessions, blocks })?.blocks).toEqual(blocks);
    expect(newPlanOf({ name: "P", trainingDays: [1], sessions, blocks: [{ id: "b", kind: "taper", weeks: 2 }] })?.blocks).toEqual([]);
    expect(newPlanOf({ name: "P", trainingDays: [1], sessions, blocks: [{ id: "b", kind: "deload", weeks: 9 }] })?.blocks).toEqual([]);
    expect(newPlanOf({ name: "P", trainingDays: [9], sessions })).toBeNull();
    expect(newPlanOf({ name: "P", trainingDays: [1], sessions: [] })).toBeNull();
  });
});

describe("COACH_TOOLS", () => {
  it("has unique names the providers accept", () => {
    const names = COACH_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n).toMatch(/^[a-z0-9_]{1,64}$/);
  });
});
