import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import {
  BibleHubError,
  clearCache,
  createHtmlCache,
  getCacheStatus,
} from "../src/index.js";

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

const tempDirs: string[] = [];

function makeTempDir(prefix = "biblehub-cache-cli-test-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("biblehub cache status & getCacheStatus", () => {
  it("reports resolved cache dir, 0 pages, and 0 bytes for a non-existent cache directory with exit code 0", async () => {
    const parent = makeTempDir();
    const missingCacheDir = join(parent, "does-not-exist");

    const coreStatus = await getCacheStatus({ cacheDir: missingCacheDir });
    assert.deepEqual(coreStatus, {
      cache_dir: missingCacheDir,
      page_count: 0,
      total_bytes: 0,
    });
    assert.equal(existsSync(missingCacheDir), false);

    const toonIo = createRecorder();
    const toonCode = await runCli(["cache", "status"], {
      stdout: toonIo.stdout,
      stderr: toonIo.stderr,
      env: { BIBLEHUB_CACHE_DIR: missingCacheDir },
    });
    assert.equal(toonCode, 0);
    assert.equal(toonIo.getStderr(), "");
    const decoded = decode(toonIo.getStdout()) as Record<string, unknown>;
    assert.equal(decoded.cache_dir, missingCacheDir);
    assert.equal(decoded.page_count, 0);
    assert.equal(decoded.total_bytes, 0);

    const jsonIo = createRecorder();
    const jsonCode = await runCli(["cache", "status", "--json"], {
      stdout: jsonIo.stdout,
      stderr: jsonIo.stderr,
      env: { BIBLEHUB_CACHE_DIR: missingCacheDir },
    });
    assert.equal(jsonCode, 0);
    assert.equal(jsonIo.getStderr(), "");
    assert.deepEqual(JSON.parse(jsonIo.getStdout()), {
      cache_dir: missingCacheDir,
      page_count: 0,
      total_bytes: 0,
    });
  });

  it("reports accurate page count and total disk bytes for populated cache while ignoring non-.gz files and symlinks", async () => {
    const cacheDir = makeTempDir();
    const outsideDir = makeTempDir();
    const outsideFile = join(outsideDir, "secret.htm.gz");
    writeFileSync(outsideFile, "outside-content");

    const cache = createHtmlCache({ cacheDir });
    await cache.set("/bsb/john/1.htm", "<html>John 1</html>");
    await cache.set("/bsb/psalms/23.htm", "<html>Psalms 23</html>");
    await cache.set("/greek/3056.htm", "<html>Logos lexicon</html>");

    // Non-.gz temp artifact and symlink inside htmlDir must not be counted
    writeFileSync(join(cache.htmlDir, "stray.tmp"), "ignore me");
    symlinkSync(outsideFile, join(cache.htmlDir, "link.htm.gz"));

    const expectedBytes =
      statSync(cache.filePathFor("/bsb/john/1.htm")).size +
      statSync(cache.filePathFor("/bsb/psalms/23.htm")).size +
      statSync(cache.filePathFor("/greek/3056.htm")).size;

    const status = await getCacheStatus({ cacheDir });
    assert.equal(status.cache_dir, cacheDir);
    assert.equal(status.page_count, 3);
    assert.equal(status.total_bytes, expectedBytes);

    const io = createRecorder();
    const code = await runCli(["cache", "status"], {
      stdout: io.stdout,
      stderr: io.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });
    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    const decoded = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(decoded.cache_dir, cacheDir);
    assert.equal(decoded.page_count, 3);
    assert.equal(decoded.total_bytes, expectedBytes);
  });
});

describe("biblehub cache clear & clearCache — full clear and idempotency", () => {
  it("removes all cached .gz entries, cleans emptied subdirectories inside html/, and reports removed count and bytes", async () => {
    const cacheDir = makeTempDir();
    const cache = createHtmlCache({ cacheDir });
    await cache.set("/bsb/john/1.htm", "<html>John 1</html>");
    await cache.set("/bsb/john/3.htm", "<html>John 3</html>");
    await cache.set("/greek/3056.htm", "<html>Logos</html>");

    const beforeStatus = await getCacheStatus({ cacheDir });
    assert.equal(beforeStatus.page_count, 3);

    const io = createRecorder();
    const code = await runCli(["cache", "clear"], {
      stdout: io.stdout,
      stderr: io.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    const decoded = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(decoded.cache_dir, cacheDir);
    assert.equal(decoded.removed_count, 3);
    assert.equal(decoded.removed_bytes, beforeStatus.total_bytes);

    // Emptied subdirectories inside html/ are cleaned up
    assert.equal(existsSync(join(cache.htmlDir, "bsb")), false);
    assert.equal(existsSync(join(cache.htmlDir, "greek")), false);

    const afterStatus = await getCacheStatus({ cacheDir });
    assert.equal(afterStatus.page_count, 0);
    assert.equal(afterStatus.total_bytes, 0);
  });

  it("is an idempotent no-op with exit code 0 on an already-empty or non-existent cache", async () => {
    const parent = makeTempDir();
    const missingCacheDir = join(parent, "never-created");

    const coreRes = await clearCache({ cacheDir: missingCacheDir });
    assert.deepEqual(coreRes, {
      cache_dir: missingCacheDir,
      removed_count: 0,
      removed_bytes: 0,
    });

    const io = createRecorder();
    const code = await runCli(["cache", "clear", "--json"], {
      stdout: io.stdout,
      stderr: io.stderr,
      env: { BIBLEHUB_CACHE_DIR: missingCacheDir },
    });

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    const parsed = JSON.parse(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.cache_dir, missingCacheDir);
    assert.equal(parsed.removed_count, 0);
    assert.equal(parsed.removed_bytes, 0);
    assert.equal(typeof parsed.message, "string");
    assert.ok(String(parsed.message).toLowerCase().includes("empty"));
  });
});

describe("biblehub cache clear --path <prefix> — selective prefix purge", () => {
  it("deletes only matching entries for page stem (greek/3056) and directory prefix (bsb/john) without touching siblings or unrelated pages", async () => {
    const cacheDir = makeTempDir();
    const cache = createHtmlCache({ cacheDir });
    await cache.set("/bsb/john/1.htm", "<html>John 1</html>");
    await cache.set("/bsb/john/3.htm", "<html>John 3</html>");
    await cache.set("/bsb/psalms/23.htm", "<html>Psalms 23</html>");
    await cache.set("/greek/3056.htm", "<html>G3056 logos</html>");
    await cache.set("/greek/30560.htm", "<html>G30560 unrelated</html>");

    // 1. Clear page stem greek/3056 — must NOT remove greek/30560.htm.gz
    const greekIo = createRecorder();
    const greekCode = await runCli(["cache", "clear", "--path", "greek/3056"], {
      stdout: greekIo.stdout,
      stderr: greekIo.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });
    assert.equal(greekCode, 0);
    assert.equal(greekIo.getStderr(), "");
    const greekDecoded = decode(greekIo.getStdout()) as Record<string, unknown>;
    assert.equal(greekDecoded.path_prefix, "greek/3056");
    assert.equal(greekDecoded.removed_count, 1);
    assert.equal(existsSync(cache.filePathFor("/greek/3056.htm")), false);
    assert.equal(existsSync(cache.filePathFor("/greek/30560.htm")), true);
    assert.equal(existsSync(cache.filePathFor("/bsb/john/1.htm")), true);

    // 2. Clear directory prefix bsb/john — removes both chapters and prunes html/bsb/john
    const johnIo = createRecorder();
    const johnCode = await runCli(["cache", "clear", "--path", "bsb/john"], {
      stdout: johnIo.stdout,
      stderr: johnIo.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });
    assert.equal(johnCode, 0);
    assert.equal(johnIo.getStderr(), "");
    const johnDecoded = decode(johnIo.getStdout()) as Record<string, unknown>;
    assert.equal(johnDecoded.path_prefix, "bsb/john");
    assert.equal(johnDecoded.removed_count, 2);
    assert.equal(existsSync(join(cache.htmlDir, "bsb", "john")), false);
    assert.equal(existsSync(cache.filePathFor("/bsb/psalms/23.htm")), true);
    assert.equal(existsSync(cache.filePathFor("/greek/30560.htm")), true);

    // 3. Exact .htm path with --path=... and trailing directory cleanup
    const psalmIo = createRecorder();
    const psalmCode = await runCli(
      ["cache", "clear", "--path=bsb/psalms/23.htm", "--json"],
      {
        stdout: psalmIo.stdout,
        stderr: psalmIo.stderr,
        env: { BIBLEHUB_CACHE_DIR: cacheDir },
      },
    );
    assert.equal(psalmCode, 0);
    const psalmParsed = JSON.parse(psalmIo.getStdout()) as Record<string, unknown>;
    assert.equal(psalmParsed.path_prefix, "bsb/psalms/23.htm");
    assert.equal(psalmParsed.removed_count, 1);
    assert.equal(existsSync(join(cache.htmlDir, "bsb")), false);
    assert.equal(existsSync(cache.filePathFor("/greek/30560.htm")), true);

    // 4. Zero-match prefix is an idempotent no-op with exit code 0
    const noMatchIo = createRecorder();
    const noMatchCode = await runCli(
      ["cache", "clear", "--path", "greek/9999", "--json"],
      {
        stdout: noMatchIo.stdout,
        stderr: noMatchIo.stderr,
        env: { BIBLEHUB_CACHE_DIR: cacheDir },
      },
    );
    assert.equal(noMatchCode, 0);
    assert.equal(noMatchIo.getStderr(), "");
    const noMatchParsed = JSON.parse(noMatchIo.getStdout()) as Record<
      string,
      unknown
    >;
    assert.equal(noMatchParsed.path_prefix, "greek/9999");
    assert.equal(noMatchParsed.removed_count, 0);
    assert.equal(noMatchParsed.removed_bytes, 0);
    assert.ok(String(noMatchParsed.message).includes("greek/9999"));
    assert.equal(existsSync(cache.filePathFor("/greek/30560.htm")), true);
  });

  it("rejects path-traversal, absolute paths, backslashes, null bytes, and empty prefixes loudly with exit code 2 without deleting any files", async () => {
    const cacheDir = makeTempDir();
    const cache = createHtmlCache({ cacheDir });
    await cache.set("/bsb/john/1.htm", "<html>John 1</html>");

    const invalidPaths = [
      "..",
      "../outside",
      "bsb/../../etc/passwd",
      "bsb/..",
      "/etc/passwd",
      "/bsb/john",
      "C:/Windows/System32",
      "bsb\\..\\escape",
      "bsb\\john",
      "bsb/john\0",
      ".",
      "./bsb",
      "bsb//john",
      "   ",
    ];

    for (const badPath of invalidPaths) {
      const io = createRecorder();
      const code = await runCli(["cache", "clear", "--path", badPath], {
        stdout: io.stdout,
        stderr: io.stderr,
        env: { BIBLEHUB_CACHE_DIR: cacheDir },
      });

      assert.equal(code, 2, `Expected exit 2 for --path ${JSON.stringify(badPath)}`);
      assert.equal(io.getStderr(), "");
      const decoded = decode(io.getStdout()) as Record<string, unknown>;
      assert.equal(decoded.code, "INVALID_CACHE_PATH");
      assert.equal(typeof decoded.help, "string");
    }

    // Empty string via core API must throw INVALID_CACHE_PATH rather than wiping cache
    await assert.rejects(
      () => clearCache({ cacheDir, pathPrefix: "" }),
      (err: unknown) =>
        err instanceof BibleHubError &&
        err.code === "INVALID_CACHE_PATH" &&
        err.exitCode === 2,
    );

    // Empty string via CLI (--path "") must also exit 2 and never wipe cache
    const emptyPathIo = createRecorder();
    const emptyPathCode = await runCli(["cache", "clear", "--path", ""], {
      stdout: emptyPathIo.stdout,
      stderr: emptyPathIo.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });
    assert.equal(emptyPathCode, 2);
    assert.equal(emptyPathIo.getStderr(), "");

    // Original cached page must still exist untouched
    assert.equal(existsSync(cache.filePathFor("/bsb/john/1.htm")), true);

    // Traversal must still fail with exit 2 even when cache directory does not exist
    const missingDir = join(makeTempDir(), "missing");
    const missingIo = createRecorder();
    const missingCode = await runCli(
      ["cache", "clear", "--path", "../etc", "--json"],
      {
        stdout: missingIo.stdout,
        stderr: missingIo.stderr,
        env: { BIBLEHUB_CACHE_DIR: missingDir },
      },
    );
    assert.equal(missingCode, 2);
    assert.equal(missingIo.getStderr(), "");
    const missingParsed = JSON.parse(missingIo.getStdout()) as Record<
      string,
      unknown
    >;
    assert.equal(missingParsed.code, "INVALID_CACHE_PATH");
  });
});

describe("biblehub cache subcommand validation and --help", () => {
  it("validates flags per subcommand (rejecting --path on cache status and unknown flags on cache clear)", async () => {
    const cacheDir = makeTempDir();

    // --path is valid for `cache clear` but MUST be rejected on `cache status`
    const statusFlagIo = createRecorder();
    const statusFlagCode = await runCli(
      ["cache", "status", "--path", "bsb/john"],
      {
        stdout: statusFlagIo.stdout,
        stderr: statusFlagIo.stderr,
        env: { BIBLEHUB_CACHE_DIR: cacheDir },
      },
    );
    assert.equal(statusFlagCode, 2);
    assert.equal(statusFlagIo.getStderr(), "");
    const statusFlagDecoded = decode(statusFlagIo.getStdout()) as Record<
      string,
      unknown
    >;
    assert.ok(String(statusFlagDecoded.error).includes("--path"));
    assert.ok(String(statusFlagDecoded.error).includes("cache status"));
    assert.ok(String(statusFlagDecoded.help).includes("--json"));
    assert.ok(!String(statusFlagDecoded.help).includes("--path"));

    // Unknown flag on `cache clear` with --json
    const clearFlagIo = createRecorder();
    const clearFlagCode = await runCli(
      ["cache", "clear", "--bogus", "--json"],
      {
        stdout: clearFlagIo.stdout,
        stderr: clearFlagIo.stderr,
        env: { BIBLEHUB_CACHE_DIR: cacheDir },
      },
    );
    assert.equal(clearFlagCode, 2);
    assert.equal(clearFlagIo.getStderr(), "");
    const clearFlagParsed = JSON.parse(clearFlagIo.getStdout()) as Record<
      string,
      unknown
    >;
    assert.ok(String(clearFlagParsed.error).includes("--bogus"));
    assert.ok(String(clearFlagParsed.error).includes("cache clear"));
    assert.ok(String(clearFlagParsed.help).includes("--path"));
    assert.ok(String(clearFlagParsed.help).includes("--json"));

    // Missing value for --path
    const missingValIo = createRecorder();
    const missingValCode = await runCli(["cache", "clear", "--path"], {
      stdout: missingValIo.stdout,
      stderr: missingValIo.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });
    assert.equal(missingValCode, 2);
    assert.equal(missingValIo.getStderr(), "");
    const missingValDecoded = decode(missingValIo.getStdout()) as Record<
      string,
      unknown
    >;
    assert.ok(String(missingValDecoded.error).includes("--path"));

    // Unexpected positional arguments on both subcommands
    const extraClearIo = createRecorder();
    const extraClearCode = await runCli(["cache", "clear", "bsb/john"], {
      stdout: extraClearIo.stdout,
      stderr: extraClearIo.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });
    assert.equal(extraClearCode, 2);
    assert.ok(
      String((decode(extraClearIo.getStdout()) as Record<string, unknown>).help).includes(
        "--path",
      ),
    );

    const extraStatusIo = createRecorder();
    const extraStatusCode = await runCli(["cache", "status", "extra"], {
      stdout: extraStatusIo.stdout,
      stderr: extraStatusIo.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });
    assert.equal(extraStatusCode, 2);
  });

  it("rejects missing or unknown subcommands on `cache` with exit code 2 and actionable hints", async () => {
    const missingSubIo = createRecorder();
    const missingSubCode = await runCli(["cache"], {
      stdout: missingSubIo.stdout,
      stderr: missingSubIo.stderr,
    });
    assert.equal(missingSubCode, 2);
    assert.equal(missingSubIo.getStderr(), "");
    const missingSubDecoded = decode(missingSubIo.getStdout()) as Record<
      string,
      unknown
    >;
    assert.ok(String(missingSubDecoded.help).includes("status"));
    assert.ok(String(missingSubDecoded.help).includes("clear"));

    const bogusSubIo = createRecorder();
    const bogusSubCode = await runCli(["cache", "purge"], {
      stdout: bogusSubIo.stdout,
      stderr: bogusSubIo.stderr,
    });
    assert.equal(bogusSubCode, 2);
    assert.equal(bogusSubIo.getStderr(), "");
    const bogusSubDecoded = decode(bogusSubIo.getStdout()) as Record<
      string,
      unknown
    >;
    assert.ok(String(bogusSubDecoded.error).includes("purge"));
    assert.ok(String(bogusSubDecoded.help).includes("status"));
    assert.ok(String(bogusSubDecoded.help).includes("clear"));
  });

  it("supports --help on `cache`, `cache status`, and `cache clear` with exit code 0", async () => {
    const cacheHelpIo = createRecorder();
    const cacheHelpCode = await runCli(["cache", "--help", "--json"], {
      stdout: cacheHelpIo.stdout,
      stderr: cacheHelpIo.stderr,
    });
    assert.equal(cacheHelpCode, 0);
    assert.equal(cacheHelpIo.getStderr(), "");
    const cacheHelp = JSON.parse(cacheHelpIo.getStdout()) as {
      command: string;
      subcommands: Array<{ name: string }>;
    };
    assert.equal(cacheHelp.command, "biblehub cache");
    assert.deepEqual(
      cacheHelp.subcommands.map((s) => s.name),
      ["status", "clear"],
    );

    const statusHelpIo = createRecorder();
    const statusHelpCode = await runCli(["cache", "status", "--help", "--json"], {
      stdout: statusHelpIo.stdout,
      stderr: statusHelpIo.stderr,
    });
    assert.equal(statusHelpCode, 0);
    const statusHelp = JSON.parse(statusHelpIo.getStdout()) as {
      command: string;
      flags: Array<{ flag: string }>;
    };
    assert.equal(statusHelp.command, "biblehub cache status");
    assert.ok(!statusHelp.flags.some((f) => f.flag.includes("--path")));

    const clearHelpIo = createRecorder();
    const clearHelpCode = await runCli(["cache", "clear", "--help", "--json"], {
      stdout: clearHelpIo.stdout,
      stderr: clearHelpIo.stderr,
    });
    assert.equal(clearHelpCode, 0);
    const clearHelp = JSON.parse(clearHelpIo.getStdout()) as {
      command: string;
      flags: Array<{ flag: string }>;
    };
    assert.equal(clearHelp.command, "biblehub cache clear");
    assert.ok(clearHelp.flags.some((f) => f.flag.includes("--path")));
  });
});

describe("no-args home view cache summary", () => {
  it("includes concise cache summary (~-collapsed dir, pages, bytes) in no-args TOON and --json home views", async () => {
    const fakeHome = makeTempDir();
    const defaultCacheDir = join(fakeHome, ".cache", "biblehub");
    const cache = createHtmlCache({ cacheDir: defaultCacheDir });
    await cache.set("/bsb/john/1.htm", "<html>John 1</html>");
    await cache.set("/greek/3056.htm", "<html>Logos</html>");

    const expectedBytes =
      statSync(cache.filePathFor("/bsb/john/1.htm")).size +
      statSync(cache.filePathFor("/greek/3056.htm")).size;

    const toonIo = createRecorder();
    const toonCode = await runCli([], {
      stdout: toonIo.stdout,
      stderr: toonIo.stderr,
      binPath: join(fakeHome, ".local", "bin", "biblehub"),
      homeDir: fakeHome,
      env: {},
    });

    assert.equal(toonCode, 0);
    assert.equal(toonIo.getStderr(), "");
    const decoded = decode(toonIo.getStdout()) as {
      bin: string;
      cache: { dir: string; pages: number; bytes: number };
      help: string[];
    };
    assert.equal(decoded.bin, "~/.local/bin/biblehub");
    assert.deepEqual(decoded.cache, {
      dir: "~/.cache/biblehub",
      pages: 2,
      bytes: expectedBytes,
    });
    assert.ok(decoded.help.some((line) => line.includes("biblehub cache")));

    const jsonIo = createRecorder();
    const jsonCode = await runCli(["--json"], {
      stdout: jsonIo.stdout,
      stderr: jsonIo.stderr,
      binPath: join(fakeHome, ".local", "bin", "biblehub"),
      homeDir: fakeHome,
      env: {},
    });

    assert.equal(jsonCode, 0);
    assert.equal(jsonIo.getStderr(), "");
    const parsed = JSON.parse(jsonIo.getStdout()) as {
      cache: { dir: string; pages: number; bytes: number };
    };
    assert.deepEqual(parsed.cache, {
      dir: "~/.cache/biblehub",
      pages: 2,
      bytes: expectedBytes,
    });
  });
});
