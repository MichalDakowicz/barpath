// Bundles @barpath/core into one file the Edge Functions import (they cannot resolve the
// package's extensionless TypeScript imports). The output is generated and not committed.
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
