import { BadToolArgs } from "./core.js";
import { appBarpath, appGuide, guide, topics } from "./guide.js";

const all: Record<string, string> = topics;
const names = Object.keys(all);

export const planningGuideSpec = {
  name: "get_planning_guide",
  description:
    "Barpath's guide to strength and muscle-building plans, as Markdown. Call it without a topic before you build, review, or change a plan, or advise on sets, reps, effort, or loads. Then open only the topics you need: a link to references/x.md or x.md means topic x. Topic barpath has the order of tool calls, the plan format, and how the app runs a plan.",
  parameters: {
    type: "object",
    properties: { topic: { type: "string", enum: names, description: "Leave out for the main guide, which says when to open each topic." } },
    additionalProperties: false,
  },
};

/** The same tool for the coach in the app, whose planner has the main guide and topic barpath in its prompt. */
export const appGuideSpec = {
  ...planningGuideSpec,
  description:
    "Barpath's guide to strength and muscle-building training, as Markdown. Open only the topic you need: a link to references/x.md or x.md means topic x. Topic barpath has how the app counts sets, runs blocks, and suggests weights.",
};

/** What the planner in the app always needs of the guide, for its prompt. */
export const plannerGuide = `${appGuide}\n\n${appBarpath}`;

/** The workout-planning skill as Markdown: SKILL.md, or one file of its references folder. */
export const planningGuide = (topic?: unknown): string => pick(topic, guide, all);

/** The same for the coach in the app, without the parts that are about the MCP server's tools. */
export const appPlanningGuide = (topic?: unknown): string => pick(topic, appGuide, { ...all, barpath: appBarpath });

function pick(topic: unknown, main: string, byTopic: Record<string, string>): string {
  if (topic === undefined) return main;
  if (typeof topic !== "string" || !Object.hasOwn(byTopic, topic)) {
    throw new BadToolArgs(`topic must be one of ${names.join(", ")}. Leave it out for the main guide.`);
  }
  return byTopic[topic];
}
