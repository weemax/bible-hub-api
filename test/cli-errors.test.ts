import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import type { FetchLike } from "../src/core/types.js";
import { createRecorder } from "./helpers/cli.js";
import {
  createFixtureFetch,
  createTempCacheDir,
  loadFixtureHtml,
} from "./helpers/fixtures.js";

const john1BsbHtml = loadFixtureHtml("bsb/john/1.htm");

let testCache: ReturnType<typeof createTempCacheDir>;

beforeEach(() => {
  testCache = createTempCacheDir();
});

afterEach(() => {
  testCache.cleanup();
});

describe("CLI validation errors (exit code 2, zero HTTP calls)", () => {
  it("rejects unknown flags on `read` before any HTTP call with inline valid flags", async () => {
    const recorded = createFixtureFetch({
      "/bsb/john/1.htm": { body: john1BsbHtml },
    });
    const io = createRecorder();

    const code = await runCli(["read", "John 1", "--bogus"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
    });

    assert.equal(code, 2);
    assert.equal(recorded.requests.length, 0);
    assert.equal(io.getStderr(), "");

    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.ok(String(parsed.error).includes("--bogus"));
    assert.ok(String(parsed.help).includes("--json"));
    assert.ok(String(parsed.help).includes("--help"));
  });

  it("emits valid JSON for unknown-flag errors when --json is also present", async () => {
    const recorded = createFixtureFetch({});
    const io = createRecorder();

    const code = await runCli(["read", "John 1", "--bogus", "--json"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
    });

    assert.equal(code, 2);
    assert.equal(recorded.requests.length, 0);
    assert.equal(io.getStderr(), "");

    const parsed = JSON.parse(io.getStdout()) as Record<string, unknown>;
    assert.ok(String(parsed.error).includes("--bogus"));
    assert.ok(String(parsed.help).includes("--json"));
  });

  it("fails with exit code 2 when required <passage> argument is missing", async () => {
    const recorded = createFixtureFetch({});
    const io = createRecorder();

    const code = await runCli(["read"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
    });

    assert.equal(code, 2);
    assert.equal(recorded.requests.length, 0);
    assert.equal(io.getStderr(), "");

    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.ok(String(parsed.error).includes("passage"));
    assert.ok(String(parsed.help).includes("biblehub read"));
  });

  it("rejects unknown books and inverted ranges with INVALID_REFERENCE and exit code 2", async () => {
    const recorded = createFixtureFetch({});

    for (const badRef of ["NotABook 1", "John 99", "John 1:5-1"]) {
      const io = createRecorder();
      const code = await runCli(["read", badRef], {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
      });

      assert.equal(code, 2, `Expected exit 2 for "${badRef}"`);
      assert.equal(io.getStderr(), "");
      const parsed = decode(io.getStdout()) as Record<string, unknown>;
      assert.equal(parsed.code, "INVALID_REFERENCE");
      assert.equal(typeof parsed.help, "string");
    }

    assert.equal(recorded.requests.length, 0);
  });

  it("rejects cross-chapter ranges with CROSS_CHAPTER_UNSUPPORTED and split-by-chapter hint", async () => {
    const recorded = createFixtureFetch({});
    const io = createRecorder();

    const code = await runCli(["read", "John 1:50-2:5"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
    });

    assert.equal(code, 2);
    assert.equal(recorded.requests.length, 0);
    assert.equal(io.getStderr(), "");

    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.code, "CROSS_CHAPTER_UNSUPPORTED");
    assert.ok(String(parsed.help).includes("John 1"));
    assert.ok(String(parsed.help).includes("John 2"));
  });

  it("returns concise per-command help for `biblehub read --help` with exit code 0", async () => {
    const recorded = createFixtureFetch({});
    const io = createRecorder();

    const code = await runCli(["read", "--help"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
    });

    assert.equal(code, 0);
    assert.equal(recorded.requests.length, 0);
    assert.equal(io.getStderr(), "");

    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.command, "biblehub read");
    assert.ok(Array.isArray(parsed.flags));
    const flagStrings = (parsed.flags as Array<{ flag: string }>).map((f) => f.flag);
    assert.ok(
      flagStrings.some((f) => f.includes("--translation") && f.includes(", -t")),
      `Expected read --help to document -t alias alongside --translation, got: ${flagStrings.join(", ")}`,
    );
    assert.ok(Array.isArray(parsed.examples));
  });

  it("hoists leading --json before valid commands and rejects leading --json before unknown commands with exit code 2", async () => {
    const recorded = createFixtureFetch({
      "/bsb/john/1.htm": { body: john1BsbHtml },
    });

    const ioRead = createRecorder();
    const codeRead = await runCli(["--json", "read", "John 1:1"], {
      fetch: recorded.fetch,
      stdout: ioRead.stdout,
      stderr: ioRead.stderr,
      env: testCache.env,
    });
    assert.equal(codeRead, 0);
    assert.equal(ioRead.getStderr(), "");
    const readParsed = JSON.parse(ioRead.getStdout()) as Record<string, unknown>;
    assert.equal(readParsed.passage, "John 1:1");
    assert.equal(readParsed.translation, "BSB");

    const ioCache = createRecorder();
    const codeCache = await runCli(["--json", "cache", "status"], {
      fetch: recorded.fetch,
      stdout: ioCache.stdout,
      stderr: ioCache.stderr,
      env: testCache.env,
    });
    assert.equal(codeCache, 0);
    assert.equal(ioCache.getStderr(), "");
    const cacheParsed = JSON.parse(ioCache.getStdout()) as Record<string, unknown>;
    assert.equal(cacheParsed.page_count, 1);

    const ioBogus = createRecorder();
    const codeBogus = await runCli(["--json", "bogus"], {
      fetch: recorded.fetch,
      stdout: ioBogus.stdout,
      stderr: ioBogus.stderr,
      env: testCache.env,
    });
    assert.equal(codeBogus, 2);
    assert.equal(ioBogus.getStderr(), "");
    const bogusParsed = JSON.parse(ioBogus.getStdout()) as Record<string, unknown>;
    assert.ok(String(bogusParsed.error).includes("bogus"));
    assert.ok(String(bogusParsed.help).includes("valid commands"));
  });

  it("rejects trailing positional arguments on top-level flags and -- separator with exit code 2", async () => {
    const recorded = createFixtureFetch({});

    for (const args of [
      ["--version", "extra"],
      ["-v", "extra"],
      ["--help", "extra"],
      ["--", "bogus"],
      ["--json", "--", "bogus"],
      ["cache", "--help", "extra"],
      ["cache", "--", "bogus"],
    ]) {
      const io = createRecorder();
      const code = await runCli(args, {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      });

      assert.equal(code, 2, `Expected exit 2 for args: ${args.join(" ")}`);
      assert.equal(io.getStderr(), "");
      const out = args.includes("--json")
        ? (JSON.parse(io.getStdout()) as Record<string, unknown>)
        : (decode(io.getStdout()) as Record<string, unknown>);
      assert.equal(typeof out.error, "string");
      assert.equal(typeof out.help, "string");
    }

    assert.equal(recorded.requests.length, 0);
  });
});

describe("CLI runtime, upstream, and parse errors (exit code 1)", () => {
  it("emits PASSAGE_NOT_FOUND and exit code 1 on upstream HTTP 404", async () => {
    const recorded = createFixtureFetch({});
    const io = createRecorder();

    const code = await runCli(["read", "John 2"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 1);
    assert.equal(recorded.requests.length, 1);
    assert.equal(io.getStderr(), "");

    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.code, "PASSAGE_NOT_FOUND");
    assert.ok(!io.getStdout().includes("at "));
  });

  it("emits PASSAGE_NOT_FOUND and exit code 1 when requested verse or range end exceeds chapter length", async () => {
    const recorded = createFixtureFetch({
      "/bsb/john/1.htm": { body: john1BsbHtml },
    });

    for (const ref of ["John 1:99", "John 1:50-99"]) {
      const io = createRecorder();
      const code = await runCli(["read", ref], {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      });

      assert.equal(code, 1, `Expected exit 1 for "${ref}"`);
      assert.equal(io.getStderr(), "");
      const parsed = decode(io.getStdout()) as Record<string, unknown>;
      assert.equal(parsed.code, "PASSAGE_NOT_FOUND");
      assert.ok(String(parsed.help).includes("51"));
    }
  });

  it("emits PARSE_ERROR and exit code 1 on malformed or empty HTTP 200 HTML", async () => {
    const recorded = createFixtureFetch({
      "/bsb/john/1.htm": {
        body: '<html><body><div id="leftbox"><div class="chap"></div></div></body></html>',
      },
    });
    const io = createRecorder();

    const code = await runCli(["read", "John 1"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 1);
    assert.equal(io.getStderr(), "");

    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.code, "PARSE_ERROR");
  });

  it("emits UPSTREAM_ERROR and exit code 1 on HTTP 500 or network failure without leaking stack traces", async () => {
    const recorded500 = createFixtureFetch({
      "/bsb/john/1.htm": { status: 500, body: "Internal Server Error" },
    });
    const io500 = createRecorder();

    const code500 = await runCli(["read", "John 1", "--json"], {
      fetch: recorded500.fetch,
      stdout: io500.stdout,
      stderr: io500.stderr,
      env: testCache.env,
      retryBaseDelayMs: 0,
    });

    assert.equal(code500, 1);
    assert.equal(io500.getStderr(), "");
    const parsed500 = JSON.parse(io500.getStdout()) as Record<string, unknown>;
    assert.equal(parsed500.code, "UPSTREAM_ERROR");

    const failingFetch: FetchLike = async () => {
      throw new Error("ECONNREFUSED 127.0.0.1:443");
    };
    const ioNet = createRecorder();

    const codeNet = await runCli(["read", "John 1"], {
      fetch: failingFetch,
      stdout: ioNet.stdout,
      stderr: ioNet.stderr,
      env: testCache.env,
    });

    assert.equal(codeNet, 1);
    assert.equal(ioNet.getStderr(), "");
    const parsedNet = decode(ioNet.getStdout()) as Record<string, unknown>;
    assert.equal(parsedNet.code, "UPSTREAM_ERROR");
    assert.ok(!ioNet.getStdout().includes("ECONNREFUSED"));
  });

  it("writes unexpected internal error diagnostics only to stderr while keeping stdout structured", async () => {
    const brokenResponseFetch: FetchLike = async () =>
      ({
        ok: true,
        status: 200,
        text: async () => {
          throw new Error("stream exploded");
        },
      }) as unknown as Response;
    const io = createRecorder();

    const code = await runCli(["read", "John 1"], {
      fetch: brokenResponseFetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 1);
    assert.ok(io.getStderr().includes("stream exploded"));
    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(typeof parsed.error, "string");
    assert.ok(!io.getStdout().includes("stream exploded"));
  });
});
