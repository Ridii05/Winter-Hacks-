#!/usr/bin/env node
/**
 * Build the single Lambda artifact used by infra/template.yaml.
 *
 * The API imports `@secret-santa/core` through the npm workspace. SAM's
 * default esbuild builder only copies the CodeUri directory, which would not
 * include the root workspace dependencies. Pre-bundling here keeps the
 * deploy artifact small, deterministic, and independent of SAM build internals.
 *
 *   npm run build:lambda
 */
import { build } from "esbuild";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outdir = path.join(root, "infra", "lambda-dist");
const outfile = path.join(outdir, "lambda.js");

await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });

await build({
  entryPoints: [path.join(root, "apps/api/src/lambda.ts")],
  outfile,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  minify: true,
  sourcemap: false,
  logLevel: "info",
});

console.log(`Lambda bundle written to ${path.relative(root, outfile)}`);
