import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { BadToolArgs } from "./core.js";
import { handleRpc, toMcpTool } from "./mcp.ts";
import { planningGuide, planningGuideSpec } from "./planningGuide.ts";

const skill = new URL("../../../.claude/skills/workout-planning/", import.meta.url);
const file = (path: string) => readFileSync(new URL(path, skill), "utf8").replaceAll("\r\n", "\n");

// Bug: the reply is JSON-escaped like the other tools', so the agent gets one line full of \n and \".
test("without a topic the agent gets SKILL.md as plain Markdown", async () => {
  const request = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: planningGuideSpec.name } };
  const reply = await handleRpc(request, [toMcpTool(planningGuideSpec, true)], async (_name, args) => planningGuide(args.topic));
  assert.deepEqual((reply.body as { result: unknown }).result, { content: [{ type: "text", text: file("SKILL.md") }] });
});

// Bug: a reference file is left out of the bundle or filed under another name, and its link leads nowhere.
test("every reference file is a topic with that file's text", () => {
  const topics = planningGuideSpec.parameters.properties.topic.enum;
  assert.deepEqual([...topics].sort(), readdirSync(new URL("references/", skill)).map((name) => name.replace(/\.md$/, "")).sort());
  for (const topic of topics) {
    assert.ok(planningGuide(topic).trim(), topic);
    assert.equal(planningGuide(topic), file(`references/${topic}.md`));
  }
});

// Bug: a mistyped topic gets an empty reply, or "constructor" gets a function, and the agent plans without the rules.
test("an unknown topic is refused with the list of topics", () => {
  for (const topic of ["split", "constructor", "../SKILL", "", null, 1]) {
    assert.throws(() => planningGuide(topic), (e: unknown) =>
      e instanceof BadToolArgs && planningGuideSpec.parameters.properties.topic.enum.every((name) => e.message.includes(name)), String(topic));
  }
});
