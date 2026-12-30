import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";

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

function createRecorder() {
  let stdout = "";
  let stderr = "";
  return {
    stdout: (chunk: string) => {
      stdout += chunk;
    },
    stderr: (chunk: string) => {
      stderr += chunk;
    },
    getStdout: () => stdout,
    getStderr: () => stderr,
  };
}

describe("AXI CLI shell and home view", () => {
  it("outputs a compact TOON home view with ~-collapsed bin, description, default Translation, and next-step commands", async () => {
    const io = createRecorder();
    const exitCode = await runCli([], {
      stdout: io.stdout,
      stderr: io.stderr,
      binPath: "/Users/alice/.local/bin/biblehub",
      homeDir: "/Users/alice",
    });

    assert.equal(exitCode, 0);
    assert.equal(io.getStderr(), "");

    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.bin, "~/.local/bin/biblehub");
    assert.equal(typeof parsed.description, "string");
    assert.ok((parsed.description as string).length > 10);
    assert.equal(parsed.default_translation, "BSB");
    assert.ok(Array.isArray(parsed.help));
    assert.ok((parsed.help as unknown[]).length >= 1);
    assert.ok(
      (parsed.help as string[]).some((line) => line.includes("biblehub read")),
    );
  });

  it("outputs valid JSON for the home view when --json is passed", async () => {
    const io = createRecorder();
    const exitCode = await runCli(["--json"], {
      stdout: io.stdout,
      stderr: io.stderr,
      binPath: "/Users/alice/bin/biblehub",
      homeDir: "/Users/alice",
    });

    assert.equal(exitCode, 0);
    assert.equal(io.getStderr(), "");

    const parsed = JSON.parse(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.bin, "~/bin/biblehub");
    assert.equal(parsed.default_translation, "BSB");
    assert.ok(Array.isArray(parsed.help));
  });

  it("runs bin/biblehub.js with no arguments and returns compact TOON home view", () => {
    const result = spawnSync(process.execPath, [binPath], {
      encoding: "utf8",
    });
    assert.equal(result.status, 0);
    assert.equal(result.stderr, "");

    const parsed = decode(result.stdout) as Record<string, unknown>;
    assert.equal(parsed.default_translation, "BSB");
    if (binPath.startsWith(homedir())) {
      assert.ok(
        (parsed.bin as string).startsWith("~/"),
        `Expected ~-collapsed bin path, got: ${String(parsed.bin)}`,
      );
    }
  });

  it("rejects unknown subcommands with exit code 2 and structured stdout error", async () => {
    const io = createRecorder();
    const exitCode = await runCli(["bogus"], {
      stdout: io.stdout,
      stderr: io.stderr,
    });

    assert.equal(exitCode, 2);
    assert.equal(io.getStderr(), "");

    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(typeof parsed.error, "string");
    assert.ok((parsed.error as string).includes("bogus"));
    assert.equal(typeof parsed.help, "string");
    assert.ok((parsed.help as string).includes("read"));
  });

  it("supports top-level --help and exits 0", async () => {
    const io = createRecorder();
    const exitCode = await runCli(["--help"], {
      stdout: io.stdout,
      stderr: io.stderr,
    });

    assert.equal(exitCode, 0);
    assert.equal(io.getStderr(), "");

    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.command, "biblehub");
    assert.ok(Array.isArray(parsed.commands));
  });
});
