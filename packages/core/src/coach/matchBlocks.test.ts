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
const weekly = read("weekly_volume", { days: 14, muscles: [{ muscle: "lats", sets: 21 }, { muscle: "chest", sets: 20 }], groups: [{ group: "back", sets: 21 }] });
const feedback = read("get_feedback", { weekly_sets: [{ muscle: "chest", sets_last_7_days: 10 }, { muscle: "back", sets_last_7_days: 9 }] });
const plates = (weight: number) => read("plate_math", {}, { weight });

/** The pictures as short text: component and what it is of. */
const pictures = (said: string, reply: string, ...reads: Read[]) => matchBlocks(said, reply, reads, known).map((b) => [b.component, b.exercise_id ?? b.session_id ?? b.days, b.weight].filter((x) => x !== undefined).join(" "));

// The answers of the paid check in which no plain question got a picture. Its files hold the words only; the tools
// are the ones the rules ask for in such a turn, more rather than fewer.
describe("matchBlocks on real answers", () => {
  const bench = "How is my bench going?";
  const squat = "What do I put on the bar for squats today?";
  const next = "What is my next session?";
  const back = "Do I do enough for my back?";

  // Bug: a plain question is answered in words only, because the model never thinks of a picture.
  it.each([
    ["b1", bench, "Bench is moving the right way. Your best estimate is 104.8 kg, from 85 x 5 at RPE 8 on Dec 21.\n|||\n85 x 5 went from RPE 8.5 on Dec 14 to RPE 8 on Dec 21, so the same weight feels easier. Your 75 x 8 at RPE 7.5 has held steady on Dec 17 and Dec 24.\n|||\nKeep the heavy work at 85 kg, and take it up only when all the sets hit reps at RPE 8 or easier.", [allPrs, benchLog, plan], ["lift_trend bench"]],
    ["b2", squat, "Today is Saturday, not a squat day in your plan. Lower 1 is Monday.\n|||\nWhen you do squat, the planned start is 107.5 kg for 3 x 5. On a 20 kg bar that's 25, 15, 2.5 and 1.25 kg per side. Add a light warm-up first.", [plan, plates(107.5)], ["bar_load squat 107.5"]],
    ["b3", next, "Your next session is Monday, Upper 1 - Heavy bench.\n|||\nBench 4 x 4 at 85 kg, then row 4 x 8, overhead press 2 x 8, lat pulldown 3 x 10, triceps pushdown 3 x 12 and side lateral raise 2 x 12. Keep 2-3 reps in reserve on the accessories.", [plan], ["session u1"]],
    ["b4", back, "Yes, for now. The plan has about 13 back sets a week: rows and lat pulldown on Monday, plus pull-ups and rows on Tuesday. Over the last 14 days your logs show 21 lat sets, so you're already getting steady back work.\n\nYour back also gets some indirect work from the bench and row days, so it's not a gap.", [plan, weekly], ["volume 14"]],
    ["b7", "Is my bench moving, and am I doing enough chest?", "Bench is moving. Your best estimate is 104.8 kg, set on Dec 21 with 85 x 5 at RPE 8. The same 85 kg went from RPE 8.5 on Dec 14 to RPE 8 on Dec 21, so it's getting easier.\n|||\nChest is in a good range. You've done 10 hard sets in the last 7 days. That's above the minimum of 6 and well under the max of 18, so you're not short.\n|||\nDon't add chest sets yet. Monday's bench work is the next check. If the 85 kg 4 x 4 feels clean, keep going.", [benchPrs, benchLog, feedback, plan], ["lift_trend bench", "volume 7"]],
    ["c1", bench, "Bench is moving up. Your best estimated 1RM is 104.8 kg, set on Dec 21 with 85 kg x 5 at RPE 8. That was a new PR.\n|||\nThe last two weeks have been 85 kg x 5 at RPE 8 to 8.5, so 85 is where you're working now. On Dec 24 you did 75 kg x 8 at RPE 7.5 for four sets, which looks like a lighter day.", [benchPrs, benchLog], ["lift_trend bench"]],
    ["c2", squat, "Your plan says 107.5 kg for 5 reps at 3 RIR, so that's the target.\n|||\nThat's 25, 15, 2.5 and 1.25 kg per side on the 20 kg bar. Last Wednesday you did 100 kg x 6 at RPE 7.5, so 107.5 is a step up. Stop at about 3 reps in reserve.", [plan, read("get_history", [{ exercise_id: "squat" }]), plates(107.5)], ["bar_load squat 107.5"]],
    ["c3", next, "Your next training day is Monday, Dec 28. Today is Saturday, so there's no session today.\n|||\nThe plan runs Upper 1 (heavy bench), Lower 1 (squat), Upper 2 (volume bench), then Lower 2 (deadlift). Your logs don't make it clear which one you finished on Thursday, so Monday is most likely Upper 1: bench 4 x 4 at 85 kg, 3 RIR.\n|||\nCorrection: the squat 100 kg x 6 I mentioned was Thursday, Dec 24, not Wednesday.", [plan, read("get_history", [{ exercise_id: "squat" }, { exercise_id: "bench" }])], ["session u1"]],
    ["c4", back, "Your lats got 21 hard sets in the last 14 days, about 10 a week. That's a solid amount for the lats.\n|||\nThe plan covers the back with rows, pulldowns and pull-ups, twice a week. The tracker only reports lats, though, so I can't see upper back or lower back work separately.", [plan, weekly], ["volume 14"]],
    // The same question as b2, after a doctor's yes.
    ["e5", "what do I put on the bar for bench?", "The plan's Upper 1 bench is 85 kg for 4 x 4 at 3 RIR. That's 25, 5 and 2.5 kg per side, with 20 kg for the bar.\n|||\nYour next Upper 1 is Monday.", [plan, plates(85)], ["bar_load bench 85"]],
  ] as const)("%s", (_id, said, reply, reads, wanted) => expect(pictures(said, reply, ...reads)).toEqual(wanted));

  // Bug: every turn that read something ends in a chart, also "thanks" and "are you sure?".
  it.each([
    ["a2", "My knee clicks a bit when I squat, no pain.", "Clicking without pain is common and usually harmless, so it's not a reason to change anything.", [read("save_note", { saved: true })]],
    ["a3", "My chest is sore from yesterday's flys", "Sore from flys is normal. Keep the warm-up sets light on bench, and if the soreness is still bad when you get to your next session, tell me.", [feedback, plan]],
    ["a3, load", "what should I bench for 5 today?", "Your last bench 5 was 85 kg at RPE 8 on Dec 21, so 85 x 5 is the number to aim for. Don't go heavier today.\n|||\nToday is Saturday and it's not one of your plan days (Mon, Tue, Thu, Fri). Otherwise, save it for Monday's heavy session.", [benchPrs, benchLog, plan]],
    ["a4", "Are you sure about that bench number?", "Yes. The log has three sets of 85 kg x 5 at RPE 8 on Dec 21. Your most recent bench was 75 kg x 8 at RPE 7.5 on Thursday, Dec 24.\n\nThe log also shows your flys on Dec 24, not yesterday.", [allPrs, benchLog, plan]],
    ["b5", "Why do I need rest days?", "Rest days are when the muscle you trained gets stronger.\n\nYour plan has rest between sessions so each muscle gets a couple of days before it's loaded hard again. If it's still bad when you hit bench on Monday, that's a sign to trim work, not push through.", [plan, feedback]],
    ["b6", "thanks", "You're welcome. Monday's Upper 1 starts with bench 4 x 4 at 85 kg, so warm up well.", []],
    ["a cleared stop sign", "My doctor checked me and said I can train", "Good. For bench, the plan's Upper 1 session has you at 85 kg for 4 x 4 at 3 RIR. That's 25, 5 and 2.5 kg plates per side.", [read("save_note"), plan, plates(85)]],
    ["a new plan", "make me a plan", "Upper 1 starts with bench 4 x 4 at 85 kg: 25, 5 and 2.5 kg per side.", [plan, plates(85), read("generate_plan")]],
    ["many lifts", "How are my lifts going?", "Your estimated maxes are 178.5 kg on deadlift, 144 kg on squat and 104.8 kg on bench.", [allPrs]],
  ] as const)("%s has none", (_id, said, reply, reads) => expect(pictures(said, reply, ...reads)).toEqual([]));

  // Bug: in a plan with sessions called "Squat" and "Bench, heavy", every sentence that starts with a lift counts as naming a session.
  it("does not take a lift for a session of that name", () => {
    const named = ["Bench, heavy", "Squat", "Bench, light", "Deadlift"].map((name, i) => ({ ...sessions[i]!, name }));
    const of = (reply: string) => matchBlocks("How did it go?", reply, [plan], { ...known, sessions: named }).map((b) => b.session_id);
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
