import { expect, it } from "vitest";
import { strengthCycle } from "../blocks";
import { exerciseById } from "../exercises";
import { cycleWords } from "./cycleWords";

const sets = (n: number, reps: number, weight?: number) => Array.from({ length: n }, () => ({ reps, weight, rir: 3 }));
const sessions = [{ id: "a", name: "Upper 1", exercises: [{ exerciseId: "row", sets: sets(3, 8) }, { exerciseId: "bench", sets: [{ reps: 5, weight: 40, kind: "warmup" as const }, ...sets(4, 4, 85)] }] }];

// Bug: the words with a new plan give other sets or weights for a week than the app then asks for.
it("tells the weeks of the first loaded lift as the app prescribes them", () => {
  let n = 0;
  expect(cycleWords(sessions, strengthCycle(() => `b${n++}`), {}, exerciseById)).toBe(
    [
      "The app sets every exercise for each week by itself, all in the same pattern. Bench press in Upper 1:",
      "Weeks 1 to 2: 4×4 @ 85 kg", "Weeks 3 to 4: 4×4 @ 87.5 kg", "Week 5, easy: 2×4 @ 77.5 kg", "Week 6: 3×2 @ 90 kg", "Weeks 7 to 8: 3×2 @ 92.5 kg", "Week 9: 3×2 @ 95 kg",
      "Week 10, max test: 1×1 @ 95 kg, 1×1 @ 102.5 kg, 1×1 @ 107.5 kg", "Week 11, easy: 2×4 @ 77.5 kg",
    ].join("\n"),
  );
  expect(cycleWords(sessions, [], {}, exerciseById)).toBeNull();
});
