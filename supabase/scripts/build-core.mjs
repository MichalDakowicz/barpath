// Bundles @barpath/core into one file the Edge Functions import (they cannot resolve the
// package's extensionless TypeScript imports), and the workout-planning skill into another.
// The outputs are generated and not committed.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

await build({
  entryPoints: ["packages/core/src/index.ts"],
  outfile: "supabase/functions/_shared/core.js",
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  logLevel: "warning",
});

const skill = ".claude/skills/workout-planning";

async function readGuide(path) {
  const text = (await readFile(`${skill}/${path}`, "utf8")).replaceAll("\r\n", "\n");
  if (!text.trim()) throw new Error(`${skill}/${path} is empty`);
  return text;
}

const guide = await readGuide("SKILL.md");
const topics = {};
// isFile() leaves out symlinks, which could point outside the folder.
const files = (await readdir(`${skill}/references`, { withFileTypes: true })).filter((f) => f.isFile() && f.name.endsWith(".md"));
for (const name of files.map((f) => f.name).sort()) topics[name.slice(0, -3)] = await readGuide(`references/${name}`);

for (const [, topic] of guide.matchAll(/\]\(references\/([^)#]+)\.md/g)) {
  if (!Object.hasOwn(topics, topic)) throw new Error(`${skill}/SKILL.md links to references/${topic}.md, which is missing`);
}

// The coach in the app has other tools than an MCP client, and its planner talks to nobody: the opening
// words and these sections are not for them. claude.test.ts looks for tools they lack in what is left.
const appGuide = forApp("SKILL.md", guide, ["How to present it"]);
const appBarpath = forApp("references/barpath.md", topics.barpath, ["Order of calls", "Plan JSON", "Where each fact comes from"]);

function forApp(path, text, leaveOut) {
  const [opening, ...sections] = text.split(/^(?=## )/m);
  const heading = (section) => section.slice(3, section.indexOf("\n")).trim();
  const missing = leaveOut.filter((h) => !sections.some((s) => heading(s) === h));
  if (missing.length) throw new Error(`${skill}/${path} has no section "${missing.join('", "')}". Renamed? Change it in build-core.mjs too.`);
  return `${opening.match(/^# .*$/m)[0]}\n\n${sections.filter((s) => !leaveOut.includes(heading(s))).join("")}`;
}

await writeFile("supabase/functions/_shared/guide.js", `export const guide = ${JSON.stringify(guide)};\nexport const topics = ${JSON.stringify(topics, null, 2)};\nexport const appGuide = ${JSON.stringify(appGuide)};\nexport const appBarpath = ${JSON.stringify(appBarpath)};\n`);
