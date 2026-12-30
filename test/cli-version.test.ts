import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";

function findRepoRoot(startDir: string): string {
  let dir = startDir;
  while (!existsSync(resolve(dir, "package.json"))) {
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`Could not locate package.json from ${startDir}`);
    }
    dir = parent;
  }
  return dir;
}

const repoRoot = findRepoRoot(import.meta.dirname);
const binPath = resolve(repoRoot, "bin", "biblehub.js");
const pkg = JSON.parse(
  readFileSync(resolve(repoRoot, "package.json"), "utf8"),
) as { version: string };

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

function timeCommand(args: string[]): number {
  const start = performance.now();
  const result = spawnSync(process.execPath, args, { encoding: "utf8" });
  const elapsed = performance.now() - start;
  assert.equal(result.status, 0, `Command failed: ${result.stderr}`);
  return elapsed;
}

describe("CLI --version fast path", () => {
  for (const flag of ["--version", "-v", "-V"]) {
    it(`prints bare package version and exits 0 for ${flag}`, () => {
      const result = spawnSync(process.execPath, [binPath, flag], {
        encoding: "utf8",
      });
      assert.equal(result.status, 0);
      assert.equal(result.stdout, `${pkg.version}\n`);
      assert.equal(result.stderr, "");
    });
  }

  it("executes near the runtime startup floor without loading heavy dependencies", () => {
    // Warm up OS filesystem caches for both paths
    timeCommand(["-e", "console.log(1)"]);
    timeCommand([binPath, "--version"]);

    const floorSamples: number[] = [];
    const versionSamples: number[] = [];

    for (let i = 0; i < 5; i++) {
      floorSamples.push(timeCommand(["-e", "console.log(1)"]));
      versionSamples.push(timeCommand([binPath, "--version"]));
    }

    const floorMedian = median(floorSamples);
    const versionMedian = median(versionSamples);
    const overhead = versionMedian - floorMedian;

    assert.ok(
      overhead < 35,
      `--version fast path overhead too high: ${overhead.toFixed(1)}ms (version=${versionMedian.toFixed(1)}ms, floor=${floorMedian.toFixed(1)}ms)`,
    );
  });
});
