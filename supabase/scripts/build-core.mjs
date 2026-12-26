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
await writeFile("supabase/functions/_shared/guide.js", `export const guide = ${JSON.stringify(guide)};\nexport const topics = ${JSON.stringify(topics, null, 2)};\n`);
