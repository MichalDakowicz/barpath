import { expect, it } from "vitest";
import { planWordsMissing } from "./planWords";

const words = { say_idea: "Bench twice a week.", say_add_weight: "Add 2.5 kg.", say_after_miss: "Same weight again.", say_deload: "Easy weeks are planned.", say_assumed: "Nothing." };
const cycle = { ...words, blocks: [{ kind: "accumulation", weeks: 4 }] };

// Bug: words that contradict the app's later weeks go out; or an ordinary sentence about time sends a finished plan back, which costs as much as a new one.
it.each([
  ["In weeks 6 to 8, keep volume bench at week 1 reps.", true],
  ["Keep the accessories at week 1 weights.", true],
  ["The 5th week is easy.", true],
  ["Find the weight for curls in week 1.", false],
  ["Bench went up 6.5 kg in the last 5 weeks.", false],
])("%s", (say_also, refused) => {
  expect(planWordsMissing("propose_plan", { ...cycle, say_also }).length > 0).toBe(refused);
  expect(planWordsMissing("propose_plan_change", { say_idea: say_also }).length > 0).toBe(refused);
  // Without a cycle nobody but the planner can say when the easy week is.
  expect(planWordsMissing("propose_plan", { ...words, say_also })).toEqual([]);
});
