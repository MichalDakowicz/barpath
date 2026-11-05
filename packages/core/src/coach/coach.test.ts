import { describe, expect, it } from "vitest";
import { e1rm } from "../e1rm";
import { setLibrary } from "../exercises";
import type { LoggedSet } from "../pr";
import { calcE1rm, calcLoad, calcPlates, weeklyVolume } from "./calc";
import { COACH_PROMPT_VERSION, coachSystemPrompt } from "./prompt";
import { BadToolArgs, CALC_TOOLS, runCalcTool } from "./tools";

const ctx = { sets: [] as LoggedSet[], bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25].map((kg) => ({ kg, count: 20 })), now: new Date("2026-11-10T12:00:00Z") };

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
});

describe("calcPlates", () => {
  it("says when the weight is not exact", () => {
    expect(calcPlates({ weight: 100 })).toMatchObject({ total: 100, exact: true, perSide: [25, 15] });
    expect(calcPlates({ weight: 101 }).exact).toBe(false);
  });
});

describe("weeklyVolume", () => {
  setLibrary([{ id: "x1", name: "Curl", short: "curl", accent: "pink", barbell: false, rest: 90, muscles: ["biceps"] }]);
  const at = (d: string) => `2026-11-${d}T10:00:00Z`;
  const s = (id: string, day: string, extra: Partial<LoggedSet> = {}): LoggedSet => ({ exerciseId: id, weight: 50, reps: 8, at: at(day), ...extra });
  it("counts work sets in the window only, by primary muscle", () => {
    const out = weeklyVolume([s("x1", "09"), s("x1", "09"), s("x1", "09", { kind: "warmup" }), s("x1", "09", { skipped: true }), s("x1", "01")], at("03"), at("11"));
    expect(out).toEqual([{ muscle: "biceps", sets: 2 }]);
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
  it("carries the tone block and the version", () => {
    expect(coachSystemPrompt("buddy")).toMatch(/training buddy/);
    expect(coachSystemPrompt("professional")).toMatch(/No hype/);
    expect(coachSystemPrompt("buddy")).toContain(`v${COACH_PROMPT_VERSION}`);
  });
  it("tells the model to use tools for numbers", () => expect(coachSystemPrompt("buddy")).toMatch(/calc_load/));
});
