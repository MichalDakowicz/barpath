import { describe, expect, it } from "vitest";
import { exerciseById } from "../exercises";
import { STANDARD_PLATES } from "../plates";
import { drawnBlock, readBlocks, readPlaced, volumeRows, type ChatBlock } from "./chatBlocks";
import { barLoadBlock, liftTrendBlock, volumeBlock, type BarLoadInput } from "./showBlock";

const now = new Date("2026-12-26T18:00:00Z");
const bench = exerciseById("bench")!;
/** One set of bench `days` before now. */
const set = (days: number, weight: number, reps = 5) => ({ id: `${days}-${weight}`, exerciseId: "bench", weight, reps, at: new Date(now.getTime() - days * 864e5).toISOString() });

describe("liftTrendBlock", () => {
  const trend = (...sets: ReturnType<typeof set>[]) => liftTrendBlock({ exercise: bench, sets, weeks: 12, now });

  // Bug: the last day was a light one, and the picture says the lifter lost 20 kg.
  it("takes the best of the last two weeks as the max now", () => {
    const b = trend(set(70, 100), set(35, 105), set(5, 110), set(1, 80));
    expect(b).toMatchObject({ now: 128.5, change: 12, weeks: 10, since: null });
    expect(b.points).toHaveLength(4);
    expect(b.text).toBe("Bench press: estimated max 128.5 kg, up 12 kg in 10 weeks.");
  });

  // Bug: two sessions a week apart make "+10 kg in 1 week", or one point makes an empty chart.
  it("claims no change over a short history and refuses a single day", () => {
    expect(trend(set(9, 100), set(2, 110))).toMatchObject({ change: null, text: "Bench press: estimated max 128.5 kg." });
    expect(() => trend(set(2, 100), set(200, 90))).toThrow(/done on 1 day in the last 12 weeks/);
  });

  // Bug: a lift dropped two months ago shows its old max as the one of today.
  it("says when the lift was last done", () => expect(trend(set(80, 100), set(40, 105))).toMatchObject({ since: "2026-11-16", text: expect.stringContaining("Last done Mon, 16 Nov 2026") }));

  // Bug: a year of near-daily training goes past the size the database takes, and the picture is lost on save.
  it("shows the best of each week for a long, dense history", () => {
    const b = liftTrendBlock({ exercise: bench, sets: Array.from({ length: 360 }, (_, i) => set(i, 100 + (i % 7))), weeks: 52, now });
    expect(b.points.length).toBeLessThanOrEqual(53);
    expect(Math.min(...b.points.slice(1, -1).map((p) => p.value))).toBeGreaterThan(123);
    expect(JSON.stringify(b).length).toBeLessThan(6000);
  });
});

describe("barLoadBlock", () => {
  const load = (over: Partial<BarLoadInput>) =>
    barLoadBlock({ exercise: bench, weight: 100, sets: 4, reps: 4, rir: 2, bar: 20, plates: STANDARD_PLATES, logged: [], planned: [], e1rms: [], said: "what do I put on the bar?", ...over });

  // Bug: the model makes up a load, and the picture gives it the look of a number from the lifter's data.
  it("refuses a weight nothing backs up and says which ones are", () => {
    expect(() => load({ weight: 137.5, logged: [100], planned: [105], e1rms: [120] })).toThrow(/backs up 137.5 kg.*plan this week: 105 kg.*a set of 4 with 2 in reserve: 100 kg/);
  });

  it.each([
    ["one they lifted", { logged: [100] }],
    ["one from the plan", { planned: [100] }],
    ["what their best gives for these reps", { e1rms: [120] }],
    ["one they wrote", { said: "show me 100 kg on the bar" }],
  ])("takes %s", (_what, over) => {
    expect(load(over)).toMatchObject({ weight: 100, perSide: [25, 15], exact: true, text: "Bench press: 100 kg, 4 × 4 reps. On each side: 25 and 15 kg." });
  });

  // Bug: "can I do 225 lb?" draws 225 kg.
  it("does not read pounds as kilos", () => expect(() => load({ weight: 225, said: "is 225 lbs too much?" })).toThrow(/backs up 225/));

  // Bug: plates that make 97.5 are drawn under a sentence that says 100.
  it("says when the plates only come close, and refuses when they are far off", () => {
    const few = [{ kg: 20, count: 2 }, { kg: 10, count: 2 }, { kg: 5, count: 2 }];
    expect(load({ weight: 92.5, logged: [92.5], plates: few })).toMatchObject({ exact: false, perSide: [20, 10, 5], text: expect.stringContaining("come closest with 90 kg") });
    expect(() => load({ logged: [100], plates: few })).toThrow(/closest is 90 kg/);
    expect(() => load({ weight: 15, logged: [15] })).toThrow(/lighter than their 20 kg bar/);
    expect(() => load({ exercise: exerciseById("pullup")!, logged: [100] })).toThrow(/not done with a barbell/);
  });
});

describe("volumeBlock", () => {
  const volume = (days: number, sets: ReturnType<typeof set>[]) => volumeBlock({ sets, days, experience: null, landmarks: [], now, lookup: exerciseById });

  // Bug: four weeks of sets are held against the range of one week, and everything looks far too much.
  it("shows sets a week whatever the period, and names what got none", () => {
    const b = volume(28, [set(40, 90), ...Array.from({ length: 20 }, (_, i) => set(i + 1, 100))]);
    const chest = b.muscles.find((m) => m.muscle === "chest")!;
    expect(chest.sets).toBe(5);
    expect(b.none).toContain("Calves");
    expect(volumeRows({ id: "x", ...b }).find((m) => m.muscle === "chest")).toMatchObject({ state: "under", to: 100, done: (5 / chest.max) * 100 });
    expect(() => volume(28, [])).toThrow(/no hard sets in the last 28 days/);
  });

  // Bug: someone who started ten days ago reads that they do a third of the work they should.
  it("counts only the days since a new lifter's first set", () => {
    const b = volume(28, Array.from({ length: 10 }, (_, i) => set(i / 2 + 5, 100)));
    expect([b.days, b.muscles.find((m) => m.muscle === "chest")!.sets]).toEqual([10, 7]);
  });
});

describe("reading blocks", () => {
  const bar: ChatBlock = { id: "b", ...barLoadBlock({ exercise: bench, weight: 100, sets: 1, reps: 1, rir: 0, bar: 20, plates: STANDARD_PLATES, logged: [100], planned: [], e1rms: [], said: "" }) };

  // Bug: a component or a shape of a newer server crashes the whole chat of an older app.
  it("draws only what this app knows, whole", () => {
    expect(drawnBlock(bar)).toBe(bar);
    for (const over of [{ component: "readiness" }, { component: "toString" }, { v: 2 }, { perSide: null }]) expect(drawnBlock({ ...bar, ...over } as ChatBlock)).toBeNull();
    expect(readBlocks([{ id: "x", v: 1, component: "new", text: "Something new." }, { id: "y" }, null])).toHaveLength(1);
    for (const none of [null, undefined, "junk", {}]) expect(readBlocks(none)).toEqual([]);
  });

  // Bug: whatever a client sends back with an interrupted reply is saved into the chat.
  it("takes back only what can be drawn, two at most", () => {
    const placed = { at: 0, block: bar };
    expect(readPlaced([placed, { at: "0", block: bar }, { at: 1, block: { ...bar, component: "x" } }, { at: 1, block: { ...bar, name: "a".repeat(7000) } }, placed, placed])).toEqual([placed, placed]);
    expect(readPlaced("junk")).toEqual([]);
  });
});
