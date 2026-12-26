import { expect, it } from "vitest";
import { CLAUDE_COACH_TOOLS, CLAUDE_PLANNER_TOOLS } from "./claude";
import { coachToolLabel } from "./toolLabels";
import { COACH_TOOLS } from "./tools";

it("has a working label for every tool, so a new one never shows as the fallback", () => {
  const names = [...COACH_TOOLS, ...CLAUDE_COACH_TOOLS, ...CLAUDE_PLANNER_TOOLS].map((t) => t.name);
  expect(names.filter((n) => coachToolLabel(n) === "Working it out")).toEqual([]);
});
