import { BadToolArgs } from "./core.js";
import { guide, topics } from "./guide.js";

const byTopic: Record<string, string> = topics;
const names = Object.keys(byTopic);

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

/** The workout-planning skill as Markdown: SKILL.md, or one file of its references folder. */
export function planningGuide(topic?: unknown): string {
  if (topic === undefined) return guide;
  if (typeof topic !== "string" || !Object.hasOwn(byTopic, topic)) {
    throw new BadToolArgs(`topic must be one of ${names.join(", ")}. Leave it out for the main guide.`);
  }
  return byTopic[topic];
}
