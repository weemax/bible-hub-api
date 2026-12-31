#!/usr/bin/env node
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runSkillGenerator } from "../dist/skill/generate.js";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "..");
const defaultOutputPath = resolve(repoRoot, "SKILL.md");

process.exitCode = await runSkillGenerator(process.argv.slice(2), {
  outputPath: defaultOutputPath,
});
