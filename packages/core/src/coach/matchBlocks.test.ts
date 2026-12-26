import { describe, expect, it } from "vitest";
import { exerciseById } from "../exercises";
import type { PlanSession } from "../plan";
import { platesFor } from "../plates";
import { asksOther, isDoubt, matchBlocks, type Known, type Read } from "./matchBlocks";

const sets = (n: number, reps: number, weight?: number) => Array.from({ length: n }, () => ({ reps, weight, rir: 3 }));
const sessions: PlanSession[] = [
  { id: "u1", name: "Upper 1 - Heavy bench", exercises: [{ exerciseId: "bench", sets: sets(4, 4, 85) }, { exerciseId: "row", sets: sets(4, 8) }, { exerciseId: "ohp", sets: sets(2, 8) }, { exerciseId: "pulldown", sets: sets(3, 10) }] },
  { id: "l1", name: "Lower 1 - Squat", exercises: [{ exerciseId: "squat", sets: sets(3, 5, 107.5) }, { exerciseId: "curl", sets: sets(3, 10) }] },
  { id: "u2", name: "Upper 2 - Volume bench", exercises: [{ exerciseId: "bench", sets: sets(4, 8, 75) }, { exerciseId: "pullup", sets: sets(3, 8) }, { exerciseId: "row", sets: sets(3, 10) }] },
  { id: "l2", name: "Lower 2 - Deadlift", exercises: [{ exerciseId: "deadlift", sets: sets(3, 4, 140) }] },
];
const known: Known = {
  lifts: [...["squat", "bench", "deadlift", "ohp", "row", "pullup"].map((id) => exerciseById(id)!), { id: "pulldown", name: "Lat Pulldown", short: "Lat Pulldown", barbell: false }, { id: "curl", name: "Leg Curl", short: "Leg Curl", barbell: false }],
  sessions, next: "u1", perSide: (w) => platesFor(w)?.perSide ?? [],
};

const read = (name: string, out: unknown = [], args = {}): Read => ({ name, args, out });
const plan = read("get_plan");
const benchPrs = read("get_prs", [{ exercise_id: "bench", best_e1rm: 105 }], { exercise_id: "bench" });
const allPrs = read("get_prs", [["deadlift", 178.5], ["squat", 144], ["bench", 105], ["row", 85.2], ["ohp", 67]].map(([exercise_id, best_e1rm]) => ({ exercise_id, best_e1rm })));
const benchLog = read("get_history", [{ exercise_id: "bench" }], { exercise_id: "bench" });
const feedback = read("get_feedback", { weekly_sets: [{ muscle: "chest", sets_last_7_days: 10 }, { muscle: "back", sets_last_7_days: 9 }] });
const plates = (weight: number) => read("plate_math", {}, { weight });

/** The pictures as short text: component and what it is of. */
const pictures = (said: string, reply: string, ...reads: Read[]) => matchBlocks(said, reply, reads, known).map((b) => [b.component, b.exercise_id ?? b.session_id ?? b.days, b.weight].filter((x) => x !== undefined).join(" "));

// The real questions and answers are in matchBlocks.turns.test.ts; these are the turns no paid check had.
describe("matchBlocks", () => {
  const bench = "How is my bench going?";
  const squat = "What do I put on the bar for squats today?";
  const next = "What is my next session?";
  const back = "Do I do enough for my back?";
  /** An answer with something for every picture, as answers have it now. */
  const full = "Friday is Lower 2 - Deadlift, 3 sets of 4 at 140 kg. Before that Upper 1 - Heavy bench on Monday: 4 sets of 4 at 85 kg, 25, 5 and 2.5 kg a side, row and overhead press. Squat is 107.5 kg on Tuesday. Your bench is at 105 kg, your squat at 144 kg. You did 10 hard chest sets.";

  // Bugs: another wording of a question gets the picture of a number that also stands in the answer; one half of a
  // question gets none; "going on the bar" is taken for progress, "my bench numbers" for numbness; Friday's question
  // gets Monday's session.
  it.each([
    ["How's my squat?", "lift_trend squat"],
    ["What's my bench max?", "lift_trend bench"],
    ["Is my bench load going up?", "lift_trend bench"],
    ["How is my bench going, and how is my squat going?", "lift_trend bench, lift_trend squat"],
    ["What's my next session, and what should I squat?", "session u1, bar_load squat 107.5"],
    ["Thanks! What do I train next?", "session u1"],
    ["What about Friday?", "session l2"],
    ["How heavy is Friday?", "session l2"],
    ["What's going on the bar for deadlift?", "bar_load deadlift 140"],
    ["How much should I squat?", "bar_load squat 107.5"],
    ["Give me my bench numbers for Monday", "bar_load bench 85"],
    ["Do I need more chest work?", "volume 7"],
    ["How many sets of chest this week?", "volume 7"],
    ["What did I bench on Monday?", ""],
    ["Why is my bench stuck?", ""],
    ["My shoulder hurts, what's my next session?", ""],
  ])("%s: %s", (said, wanted) => expect(pictures(said, full, plan, allPrs, feedback).join(", ")).toBe(wanted));

  // Bugs: a question the rule cannot read gets no picture at all, two, or one of another lift than it names.
  it("lets the answer decide when the question says nothing clear", () => {
    expect(pictures("Jak mi idzie wyciskanie?", "Dobrze, 105 kg w bench press.", allPrs)).toEqual(["lift_trend bench"]);
    expect(pictures("yes", full, plan, allPrs, feedback)).toHaveLength(1);
    expect(pictures("and squats?", "Bench has 85 kg, 25, 5 and 2.5 kg a side.", plan)).toEqual([]);
  });

  // Bug: a turn that made a plan, or an answer about every lift, ends in a chart of one of them.
  it.each([
    ["a new plan", "make me a plan", "Upper 1 starts with bench 4 x 4 at 85 kg: 25, 5 and 2.5 kg per side.", [plan, plates(85), read("generate_plan")]],
    ["many lifts", "How are my lifts going?", "Your estimated maxes are 178.5 kg on deadlift, 144 kg on squat and 104.8 kg on bench.", [allPrs]],
  ] as const)("%s has none", (_id, said, reply, reads) => expect(pictures(said, reply, ...reads)).toEqual([]));

  // Bug: in a plan with sessions called "Squat" and "Bench, heavy", every sentence that starts with a lift counts as naming a session.
  it("does not take a lift for a session of that name", () => {
    const named = ["Bench, heavy", "Squat", "Bench, light", "Deadlift"].map((name, i) => ({ ...sessions[i]!, name }));
    const of = (reply: string) => matchBlocks("What is my next session?", reply, [plan], { ...known, sessions: named }).map((b) => b.session_id);
    expect(["Bench was 85 kg x 5 on Monday.", "Squat was 100 kg x 6 on Thursday.", "Bench, heavy on Monday."].map(of)).toEqual([[], [], ["u1"]]);
  });

  // Bug: a model that follows the rules, and so lists no plates, sets or records, gets no picture for it.
  it.each([
    [bench, "Up and steady. Same weight, less effort than two weeks ago.", [benchLog], ["lift_trend bench"]],
    ["How is my bench press going?", "Your estimated max is 105 kg.", [allPrs], ["lift_trend bench"]],
    [squat, "107.5 kg, on Tuesday.", [plan], ["bar_load squat 107.5"]],
    ["What should I bench for a hard 5?", "82.5 kg.", [benchPrs, read("calc_load", { weight: 82.5 }, { e1rm: 104.8, reps: 5, rir: 3 })], ["bar_load bench 82.5"]],
    [next, "Upper 1 on Monday, with bench as the main lift.", [plan], ["session u1"]],
    [back, "Yes: 9 hard sets last week, inside your range.", [feedback], ["volume 7"]],
  ] as const)("takes a short answer to %s", (said, reply, reads, wanted) => expect(pictures(said, reply, ...reads)).toEqual(wanted));
});

// Turns of the last paid check, with the plan it had: two squat days, the lighter one first.
describe("matchBlocks on the bar and the plan", () => {
  const squatDays: PlanSession[] = [
    { id: "l1", name: "Lower 1: Deadlift", exercises: [{ exerciseId: "deadlift", sets: sets(3, 4, 152.5) }, { exerciseId: "squat", sets: sets(3, 6, 102.5) }] },
    { id: "l2", name: "Lower 2: Squat", exercises: [{ exerciseId: "squat", sets: sets(3, 4, 110) }] },
  ];
  const of = (said: string, reply: string, reads: Read[], drawn: string[] = []) =>
    matchBlocks(said, reply, reads, { ...known, sessions: squatDays, next: "l1" }, drawn).map((b) => [b.component, b.exercise_id ?? b.session_id ?? b.days, b.weight].filter((x) => x !== undefined).join(" "));
  const squatPrs = read("get_prs", [{ exercise_id: "squat", best_e1rm: 144 }], { exercise_id: "squat" });
  const load = read("calc_load", { weight: 117.5 }, { e1rm: 144, reps: 5, rir: 3 });

  // Bugs: "which plates for squatting?" without a bar, because only "squat" and "squats" counted; the trend instead of
  // the bar, because the answer also gave the estimated max; the later session's weight, or one from that max, on the bar.
  it.each([
    ["Which plates go on for squatting?", "For Lower 2 it's 110 kg: 25 and 20 a side. Lower 1 has 102.5 kg.", [read("get_gym"), plan]],
    ["What do I put on the bar for squats today?", "Today is a rest day. On Tuesday it's 102.5 kg for 3 sets of 6, then 110 kg on Friday. Your estimated max is 144 kg.", [plan, squatPrs]],
    ["How should I load the bar for my squats?", "About 117.5 kg for 5.", [squatPrs, load]],
  ])("%s draws the next planned set", (said, reply, reads) => expect(of(said, reply, reads)).toEqual(["bar_load squat 102.5"]));

  // Bug: the plan's 3 x 6 is drawn under an answer about the single or the five they asked for.
  it("draws the worked out load when they name other reps", () => {
    expect(of("What should I load on the bar for squats for a hard 5?", "117.5 kg.", [plan, load])).toEqual(["bar_load squat 117.5"]);
    expect(["for 6", "for a set of six", "today", "for 3 weeks"].map((s) => asksOther(`load for squats ${s}?`, 6))).toEqual([false, false, false, false]);
    expect(["for 5", "for a heavy triple", "3x5", "at 120 kg", "for my 1rm"].map((s) => asksOther(`load for squats ${s}?`, 6))).toEqual([true, true, true, true, true]);
  });

  // Bug: a question with two halves gets the picture of one, because the model had shown that one and code then stopped looking.
  it("adds what the model's own picture leaves open, and nothing else", () => {
    const count = read("weekly_volume", { days: 7, groups: [{ group: "chest", sets: 10, plan_a_week: 12 }] });
    expect(of("Is my bench moving, and am I doing enough chest?", "Yes, your estimated max is 105 kg. And yes, 10 hard sets in the last 7 days.", [benchPrs, count], ["lift_trend"])).toEqual(["volume 7"]);
    expect(of("Do I do enough for my chest?", "Yes: the plan has 12 sets a week.", [count])).toEqual(["volume 7"]);
    expect(of("Do I do enough for my chest?", "Yes, 10 hard sets. Lower 1: Deadlift has squats 3 x 6 and deadlift 3 x 4 too.", [count, plan], ["volume"])).toEqual([]);
    expect(of("How is my squat going?", "Up. Your estimated max is 144 kg, and Tuesday has 102.5 kg.", [squatPrs, plan], ["lift_trend"])).toEqual([]);
  });

  // Bug: "are you sure?" gets a chart where the lifter wants a yes or a no.
  it("leaves a doubt without a picture", () => {
    const reply = "Yes. Tuesday has 102.5 kg for 3 sets of 6. Your estimated max is 144 kg.";
    for (const said of ["are you sure?", "Are you sure about the squat bar?", "really?", "ok, sure?", "that\u2019s not right, my squat bar", "is that right?", "double check the squat bar please"]) expect(of(said, reply, [plan, squatPrs]), said).toEqual([]);
    expect(["sure, load the bar", "that's right, now squats", "is this right for the bar on squats?", "what's wrong with my squat"].filter(isDoubt)).toEqual([]);
  });
});
