import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { COMMANDS, CLI_DESCRIPTION, DEFAULT_TRANSLATION } from "../src/cli/guidance.js";
import { renderSkillMarkdown, runSkillGenerator } from "../src/skill/generate.js";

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
const generatorScript = resolve(repoRoot, "scripts", "generate-skill.mjs");
const committedSkillPath = resolve(repoRoot, "SKILL.md");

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

function parseFrontmatter(markdown: string): {
  name?: string;
  description?: string;
  body: string;
} {
  const match = markdown.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  assert.ok(match, "Expected YAML frontmatter delimited by --- lines");
  const rawHeader = match[1]!;
  const body = match[2]!;
  const fields: Record<string, string> = {};
  for (const line of rawHeader.split("\n")) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    fields[key] = value;
  }
  return {
    name: fields["name"],
    description: fields["description"],
    body,
  };
}

describe("Agent Skill generation (SKILL.md)", () => {
  it("renders trigger-shaped YAML frontmatter and canonical CLI guidance without live state", () => {
    const markdown = renderSkillMarkdown();
    const { name, description, body } = parseFrontmatter(markdown);

    assert.equal(name, "biblehub");
    assert.ok(description && description.length >= 40, "Expected non-empty trigger description");
    assert.match(description, /Passage/i);
    assert.match(description, /Translation/i);
    assert.match(description, /Verse Analysis/i);
    assert.match(description, /Strong's Number/i);
    assert.match(description, /Lexicon Entry|Lexicon Entries/i);
    assert.match(description, /Concordance Entry/i);

    // Core description and defaults from guidance.ts
    assert.ok(body.includes(CLI_DESCRIPTION), "Expected canonical CLI description");
    assert.ok(body.includes(DEFAULT_TRANSLATION), "Expected default Translation BSB");

    // All CLI commands, subcommands, and flags from guidance.ts must be documented
    for (const cmd of COMMANDS) {
      assert.ok(
        body.includes(`### \`${cmd.name}\``),
        `Expected section for command ${cmd.name}`,
      );
      assert.ok(
        body.includes(cmd.summary),
        `Expected summary for command ${cmd.name}`,
      );
      for (const flag of cmd.flags) {
        assert.ok(
          body.includes(flag.name),
          `Expected flag ${flag.name} for command ${cmd.name}`,
        );
      }
      for (const sub of cmd.subcommands ?? []) {
        assert.ok(
          body.includes(`#### \`${cmd.name} ${sub.name}\``),
          `Expected section for subcommand ${cmd.name} ${sub.name}`,
        );
        assert.ok(
          body.includes(sub.summary),
          `Expected summary for subcommand ${cmd.name} ${sub.name}`,
        );
        for (const subFlag of sub.flags) {
          assert.ok(
            body.includes(subFlag.name),
            `Expected flag ${subFlag.name} for subcommand ${cmd.name} ${sub.name}`,
          );
        }
      }
    }

    // Portable non-interactive invocation examples (no global install assumed)
    assert.ok(body.includes('npx -y bible-hub-api read "John 1"'));
    assert.ok(body.includes('npx -y bible-hub-api analyze "John 1:1" --word "Word" --define'));
    assert.ok(body.includes("npx -y bible-hub-api define G3056"));
    assert.ok(body.includes("npx -y bible-hub-api occurrences G3056"));
    assert.ok(body.includes("npx -y bible-hub-api translations"));
    assert.ok(body.includes("npx -y bible-hub-api cache status"));
    assert.ok(body.includes("npx -y bible-hub-api cache clear"));
    assert.ok(body.includes("npx -y bible-hub-api mcp"));

    // Output format, environment variables, and exit codes
    assert.match(body, /TOON/);
    assert.ok(body.includes("--json"));
    assert.ok(body.includes("BIBLEHUB_TRANSLATION"));
    assert.ok(body.includes("BIBLEHUB_CACHE_DIR"));
    assert.match(body, /`0`/);
    assert.match(body, /`1`/);
    assert.match(body, /`2`/);

    // Must omit live runtime state and machine-specific paths
    assert.doesNotMatch(body, /~\/\.cache/);
    assert.doesNotMatch(body, /\/Users\//);
    assert.doesNotMatch(body, /\/home\//);
    assert.doesNotMatch(body, /\bpage_count\b|\btotal_bytes\b|\bbin:\s/);

    // Must not require or instruct installing global SessionStart hooks
    assert.doesNotMatch(body, /SessionStart/);
  });

  it("is completely deterministic and ignores runtime environment variables", () => {
    const prevTranslation = process.env["BIBLEHUB_TRANSLATION"];
    const prevCacheDir = process.env["BIBLEHUB_CACHE_DIR"];
    try {
      process.env["BIBLEHUB_TRANSLATION"] = "kjv";
      process.env["BIBLEHUB_CACHE_DIR"] = "/tmp/some-local-cache-dir";
      const first = renderSkillMarkdown();

      process.env["BIBLEHUB_TRANSLATION"] = "esv";
      process.env["BIBLEHUB_CACHE_DIR"] = "/var/tmp/other-cache-dir";
      const second = renderSkillMarkdown();

      assert.equal(first, second);
      assert.ok(!first.includes("/tmp/some-local-cache-dir"));
      assert.ok(!first.includes("/var/tmp/other-cache-dir"));
    } finally {
      if (prevTranslation === undefined) {
        delete process.env["BIBLEHUB_TRANSLATION"];
      } else {
        process.env["BIBLEHUB_TRANSLATION"] = prevTranslation;
      }
      if (prevCacheDir === undefined) {
        delete process.env["BIBLEHUB_CACHE_DIR"];
      } else {
        process.env["BIBLEHUB_CACHE_DIR"] = prevCacheDir;
      }
    }
  });

  it("writes SKILL.md in generate mode and passes --check when fresh", async () => {
    const dir = mkdtempSync(join(tmpdir(), "biblehub-skill-"));
    try {
      const targetPath = join(dir, "SKILL.md");

      const genIo = createRecorder();
      const genCode = await runSkillGenerator(["--output", targetPath], {
        stdout: genIo.stdout,
        stderr: genIo.stderr,
      });
      assert.equal(genCode, 0);
      assert.equal(genIo.getStderr(), "");
      assert.equal(readFileSync(targetPath, "utf8"), renderSkillMarkdown());

      const checkIo = createRecorder();
      const checkCode = await runSkillGenerator(
        ["--check", "--output", targetPath],
        {
          stdout: checkIo.stdout,
          stderr: checkIo.stderr,
        },
      );
      assert.equal(checkCode, 0);
      assert.equal(checkIo.getStderr(), "");
      assert.match(checkIo.getStdout(), /up to date/i);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails --check with exit 1 and actionable hint when SKILL.md is missing or stale", async () => {
    const dir = mkdtempSync(join(tmpdir(), "biblehub-skill-stale-"));
    try {
      const targetPath = join(dir, "SKILL.md");

      const missingIo = createRecorder();
      const missingCode = await runSkillGenerator(
        ["--check", "--output", targetPath],
        {
          stdout: missingIo.stdout,
          stderr: missingIo.stderr,
        },
      );
      assert.equal(missingCode, 1);
      assert.match(missingIo.getStderr(), /missing/i);
      assert.match(missingIo.getStderr(), /npm run skill:generate/);

      writeFileSync(targetPath, `${renderSkillMarkdown()}\n<!-- stale -->\n`, "utf8");

      const staleIo = createRecorder();
      const staleCode = await runSkillGenerator(
        ["--check", "--output", targetPath],
        {
          stdout: staleIo.stdout,
          stderr: staleIo.stderr,
        },
      );
      assert.equal(staleCode, 1);
      assert.match(staleIo.getStderr(), /out of date|stale/i);
      assert.match(staleIo.getStderr(), /npm run skill:generate/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects unknown flags with exit code 2", async () => {
    const io = createRecorder();
    const code = await runSkillGenerator(["--bogus"], {
      stdout: io.stdout,
      stderr: io.stderr,
    });
    assert.equal(code, 2);
    assert.match(io.getStderr(), /unknown flag.*--bogus/i);
  });

  it("matches the committed repo-root SKILL.md byte-for-byte and passes scripts/generate-skill.mjs --check", () => {
    assert.ok(
      existsSync(committedSkillPath),
      `Expected committed SKILL.md at ${committedSkillPath}`,
    );
    assert.equal(
      readFileSync(committedSkillPath, "utf8"),
      renderSkillMarkdown(),
      "Committed SKILL.md is stale; run `npm run skill:generate`",
    );

    const checkCommitted = spawnSync(
      process.execPath,
      [generatorScript, "--check"],
      { encoding: "utf8" },
    );
    assert.equal(
      checkCommitted.status,
      0,
      `Expected --check to exit 0, stderr=${checkCommitted.stderr}`,
    );
    assert.equal(checkCommitted.stderr, "");
  });

  it("runs scripts/generate-skill.mjs end-to-end on temp files for generate and --check (fresh and stale)", () => {
    const dir = mkdtempSync(join(tmpdir(), "biblehub-skill-cli-"));
    try {
      const targetPath = join(dir, "SKILL.md");

      const gen = spawnSync(
        process.execPath,
        [generatorScript, "--output", targetPath],
        { encoding: "utf8" },
      );
      assert.equal(gen.status, 0, `generate failed: ${gen.stderr}`);
      assert.equal(readFileSync(targetPath, "utf8"), renderSkillMarkdown());

      const fresh = spawnSync(
        process.execPath,
        [generatorScript, "--check", "--output", targetPath],
        { encoding: "utf8" },
      );
      assert.equal(fresh.status, 0, `fresh check failed: ${fresh.stderr}`);

      writeFileSync(targetPath, "# drifted\n", "utf8");
      const stale = spawnSync(
        process.execPath,
        [generatorScript, "--check", "--output", targetPath],
        { encoding: "utf8" },
      );
      assert.equal(stale.status, 1);
      assert.match(stale.stderr, /npm run skill:generate/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("installs and requires no SessionStart hook files in the repository", () => {
    assert.equal(existsSync(resolve(repoRoot, ".claude", "settings.json")), false);
    assert.equal(existsSync(resolve(repoRoot, ".codex", "hooks.json")), false);
    assert.equal(existsSync(resolve(repoRoot, ".opencode", "plugins")), false);
  });
});
