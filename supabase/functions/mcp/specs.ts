import { AGENT_SAVE_NOTE, CALC_TOOLS, READ_TOOLS, WRITE_TOOLS } from "../_shared/core.js";
import { toMcpTool } from "../_shared/mcp.ts";
import { planningGuideSpec } from "../_shared/planningGuide.ts";
import { planSpecs } from "./plans.ts";

const draft = WRITE_TOOLS.find((spec) => spec.name === "generate_plan")!;

export const mcpTools = [
  toMcpTool(planningGuideSpec, true),
  ...[...READ_TOOLS, ...CALC_TOOLS].map((spec) => toMcpTool(spec, true)),
  ...[WRITE_TOOLS.find((spec) => spec.name === "update_profile")!, AGENT_SAVE_NOTE].map((spec) => toMcpTool(spec, false)),
  ...planSpecs,
  toMcpTool({
    ...draft,
    name: "generate_plan_draft",
    description: "Draft a plan for 2 to 6 training days using the lifter's gym, preferences, and records. Returns editable sessions, blocks, and notes. Save an approved draft with save_plan.",
  }, true),
];
