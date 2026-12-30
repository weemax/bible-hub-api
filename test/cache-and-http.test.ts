import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import {
  createHtmlCache,
  createPageFetcher,
  DEFAULT_USER_AGENT,
  readPassage,
  resolveCacheDir,
} from "../src/index.js";
import type { FetchLike } from "../src/core/types.js";
import { createFixtureFetch, loadFixtureHtml } from "./helpers/fixtures.js";

const john1BsbHtml = loadFixtureHtml("bsb/john/1.htm");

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

function makeTempDir(prefix = "biblehub-cache-test-"): string {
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

describe("permanent raw-HTML disk cache", () => {
  it("resolves cache directory in precedence order: explicit cacheDir -> BIBLEHUB_CACHE_DIR -> XDG_CACHE_HOME/biblehub -> ~/.cache/biblehub", () => {
    const explicit = resolveCacheDir({
      cacheDir: "/custom/explicit",
      env: {
        BIBLEHUB_CACHE_DIR: "/custom/env-dir",
        XDG_CACHE_HOME: "/custom/xdg",
      },
      homeDir: "/Users/alice",
    });
    assert.equal(explicit, "/custom/explicit");

    const fromBibleHubEnv = resolveCacheDir({
      env: {
        BIBLEHUB_CACHE_DIR: "/custom/env-dir",
        XDG_CACHE_HOME: "/custom/xdg",
      },
      homeDir: "/Users/alice",
    });
    assert.equal(fromBibleHubEnv, "/custom/env-dir");

    const fromXdg = resolveCacheDir({
      env: {
        BIBLEHUB_CACHE_DIR: "   ",
        XDG_CACHE_HOME: "/custom/xdg",
      },
      homeDir: "/Users/alice",
    });
    assert.equal(fromXdg, "/custom/xdg/biblehub");

    const fromHome = resolveCacheDir({
      env: {
        BIBLEHUB_CACHE_DIR: "",
        XDG_CACHE_HOME: "",
      },
      homeDir: "/Users/alice",
    });
    assert.equal(fromHome, "/Users/alice/.cache/biblehub");
  });

  it("stores and reads gzipped raw HTML deterministically under html/<path>.gz and atomically overwrites", async () => {
    const dir = makeTempDir();
    const cache = createHtmlCache({ cacheDir: dir });

    assert.equal(await cache.get("/bsb/john/1.htm"), null);

    const firstHtml = "<html><body><p>In the beginning was the Word.</p></body></html>";
    await cache.set("/bsb/john/1.htm", firstHtml);

    const expectedFile = join(dir, "html", "bsb", "john", "1.htm.gz");
    assert.equal(existsSync(expectedFile), true);
    assert.equal(gunzipSync(readFileSync(expectedFile)).toString("utf8"), firstHtml);
    assert.equal(await cache.get("/bsb/john/1.htm"), firstHtml);
    assert.equal(await cache.get("bsb/john/1.htm"), firstHtml);

    const updatedHtml = "<html><body><p>Updated chapter HTML.</p></body></html>";
    await cache.set("/bsb/john/1.htm", updatedHtml);
    assert.equal(gunzipSync(readFileSync(expectedFile)).toString("utf8"), updatedHtml);
    assert.equal(await cache.get("/bsb/john/1.htm"), updatedHtml);
  });

  it("rejects path traversal keys so writes cannot escape html/", async () => {
    const dir = makeTempDir();
    const cache = createHtmlCache({ cacheDir: dir });

    await assert.rejects(() => cache.set("/../escape.htm", "bad"));
    await assert.rejects(() => cache.get("/bsb/../../etc/passwd"));
    await assert.rejects(() => cache.set("bsb\\..\\escape.htm", "bad"));
  });

  it("caches fetched chapters permanently on disk and serves repeat reads and other verses in the same chapter with zero fetch calls", async () => {
    const cacheDir = makeTempDir();
    const recorded = createFixtureFetch({
      "/bsb/john/1.htm": { body: john1BsbHtml },
    });

    const firstIo = createRecorder();
    const firstCode = await runCli(["read", "John 1:1"], {
      fetch: recorded.fetch,
      stdout: firstIo.stdout,
      stderr: firstIo.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });

    assert.equal(firstCode, 0);
    assert.equal(recorded.requests.length, 1);

    const cachedFile = join(cacheDir, "html", "bsb", "john", "1.htm.gz");
    assert.equal(existsSync(cachedFile), true);
    assert.equal(gunzipSync(readFileSync(cachedFile)).toString("utf8"), john1BsbHtml);

    // Backdate mtime by 5 years to confirm cache never expires automatically
    const fiveYearsAgo = new Date(Date.now() - 5 * 365 * 24 * 60 * 60 * 1000);
    utimesSync(cachedFile, fiveYearsAgo, fiveYearsAgo);

    const offlineFetch: FetchLike = async () => {
      throw new Error("should not call network on cache hit");
    };

    // Second read for another verse range in the same chapter uses disk cache with 0 fetch calls
    const secondIo = createRecorder();
    const secondCode = await runCli(["read", "John 1:14-18"], {
      fetch: offlineFetch,
      stdout: secondIo.stdout,
      stderr: secondIo.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });

    assert.equal(secondCode, 0);
    assert.equal(secondIo.getStderr(), "");
    const decoded = decode(secondIo.getStdout()) as Record<string, unknown>;
    assert.equal(decoded.passage, "John 1:14-18");
    assert.equal((decoded.verses as unknown[]).length, 5);

    // Direct core API readPassage also hits the same permanent cache with zero fetch calls
    const passage = await readPassage("John 1", {
      fetch: offlineFetch,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });
    assert.equal(passage.verses.length, 51);
  });

  it("bypasses cache on --refresh, fetches fresh upstream HTML, and overwrites the cached file", async () => {
    const cacheDir = makeTempDir();
    const initialFetch = createFixtureFetch({
      "/bsb/john/1.htm": { body: john1BsbHtml },
    });

    const firstCode = await runCli(["read", "John 1:1"], {
      fetch: initialFetch.fetch,
      stdout: () => {},
      stderr: () => {},
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });
    assert.equal(firstCode, 0);
    assert.equal(initialFetch.requests.length, 1);

    const updatedHtml = john1BsbHtml.replace(
      "In the beginning was the Word, and the Word was with God, and the Word was God.",
      "In the beginning was the Logos, and the Logos was with God, and the Logos was God.",
    );
    const refreshFetch = createFixtureFetch({
      "/bsb/john/1.htm": { body: updatedHtml },
    });
    const refreshIo = createRecorder();

    const refreshCode = await runCli(["read", "John 1:1", "--refresh", "--json"], {
      fetch: refreshFetch.fetch,
      stdout: refreshIo.stdout,
      stderr: refreshIo.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });

    assert.equal(refreshCode, 0);
    assert.equal(refreshIo.getStderr(), "");
    assert.equal(refreshFetch.requests.length, 1);

    const refreshed = JSON.parse(refreshIo.getStdout()) as {
      verses: Array<{ verse: number; text: string }>;
    };
    assert.equal(
      refreshed.verses[0]?.text,
      "In the beginning was the Logos, and the Logos was with God, and the Logos was God.",
    );

    // Subsequent offline read (without --refresh) serves the newly overwritten cache entry
    const offlineFetch: FetchLike = async () => {
      throw new Error("should not hit network after refresh updated cache");
    };
    const afterRefresh = await readPassage("John 1:1", {
      fetch: offlineFetch,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
    });
    assert.equal(
      afterRefresh.verses[0]?.text,
      "In the beginning was the Logos, and the Logos was with God, and the Logos was God.",
    );
  });

  it("documents --refresh in `biblehub read --help` and unknown-flag hints", async () => {
    const helpIo = createRecorder();
    const helpCode = await runCli(["read", "--help", "--json"], {
      stdout: helpIo.stdout,
      stderr: helpIo.stderr,
    });
    assert.equal(helpCode, 0);
    const helpObj = JSON.parse(helpIo.getStdout()) as {
      usage: string;
      flags: Array<{ flag: string }>;
    };
    assert.ok(helpObj.usage.includes("--refresh"));
    assert.ok(helpObj.flags.some((f) => f.flag === "--refresh"));
  });
});

describe("polite HTTP transport — User-Agent and concurrency cap", () => {
  it("sends an identifying User-Agent header on outbound requests", async () => {
    const cacheDir = makeTempDir();
    const seenUserAgents: Array<string | null> = [];

    const fetch: FetchLike = async (_input, init) => {
      const headers = new Headers(init?.headers);
      seenUserAgents.push(headers.get("user-agent"));
      return new Response(john1BsbHtml, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    };

    await readPassage("John 1:1", { fetch, cacheDir });
    assert.equal(seenUserAgents.length, 1);
    assert.equal(seenUserAgents[0], DEFAULT_USER_AGENT);
    assert.ok(seenUserAgents[0]!.includes("biblehub"));
  });

  it("enforces a maximum concurrency of 2 in-flight upstream requests across concurrent fetches and readPassage calls", async () => {
    const cacheDir = makeTempDir();
    let inFlight = 0;
    let maxObservedInFlight = 0;
    const resolvers: Array<() => void> = [];

    const controlledFetch: FetchLike = async () => {
      inFlight += 1;
      maxObservedInFlight = Math.max(maxObservedInFlight, inFlight);
      await new Promise<void>((resolve) => {
        resolvers.push(resolve);
      });
      inFlight -= 1;
      return new Response(john1BsbHtml, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    };

    const fetcher = createPageFetcher({ fetch: controlledFetch, cacheDir });
    const paths = [
      "/bsb/john/1.htm",
      "/bsb/john/2.htm",
      "/bsb/john/3.htm",
      "/bsb/john/4.htm",
      "/bsb/john/5.htm",
    ];
    const pending = paths.map((p) => fetcher.fetchHtml(p));

    // Allow microtasks to settle so the first batch enters fetch
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(inFlight, 2);
    assert.equal(resolvers.length, 2);

    // Pre-seed a cached page and confirm cache hits resolve immediately even while both upstream slots are busy
    const cache = createHtmlCache({ cacheDir });
    await cache.set("/bsb/psalms/23.htm", "<html>cached</html>");
    const cachedResult = await fetcher.fetchHtml("/bsb/psalms/23.htm");
    assert.equal(cachedResult.fromCache, true);
    assert.equal(cachedResult.html, "<html>cached</html>");

    // Release requests one by one and ensure at most 2 are ever in flight
    while (resolvers.length > 0 || inFlight > 0) {
      const next = resolvers.shift();
      if (next) {
        next();
      }
      await new Promise((r) => setTimeout(r, 5));
    }

    const results = await Promise.all(pending);
    assert.equal(results.length, 5);
    assert.equal(maxObservedInFlight, 2);

    // Also verify concurrent top-level readPassage calls share the max-2 cap
    const cacheDir2 = makeTempDir();
    let inFlight2 = 0;
    let maxInFlight2 = 0;
    const delayedFetch: FetchLike = async () => {
      inFlight2 += 1;
      maxInFlight2 = Math.max(maxInFlight2, inFlight2);
      await new Promise((r) => setTimeout(r, 15));
      inFlight2 -= 1;
      return new Response(john1BsbHtml, { status: 200 });
    };

    await Promise.all([
      readPassage("John 1:1", { fetch: delayedFetch, cacheDir: cacheDir2 }),
      readPassage("John 2:1", { fetch: delayedFetch, cacheDir: cacheDir2 }),
      readPassage("John 3:1", { fetch: delayedFetch, cacheDir: cacheDir2 }),
      readPassage("John 4:1", { fetch: delayedFetch, cacheDir: cacheDir2 }),
    ]);
    assert.equal(maxInFlight2, 2);
  });
});

describe("polite HTTP transport — exponential backoff retries and 404 handling", () => {
  it("retries HTTP 429 and 5xx with exponential backoff and succeeds once upstream returns 200", async () => {
    const cacheDir = makeTempDir();
    const statuses = [429, 503, 200];
    let attempts = 0;
    const sleeps: number[] = [];

    const flakyFetch: FetchLike = async () => {
      const status = statuses[attempts] ?? 200;
      attempts += 1;
      if (status === 200) {
        return new Response(john1BsbHtml, { status: 200 });
      }
      return new Response("temporary error", { status });
    };

    const passage = await readPassage("John 1:1", {
      fetch: flakyFetch,
      cacheDir,
      retryBaseDelayMs: 100,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    assert.equal(attempts, 3);
    assert.deepEqual(sleeps, [100, 200]);
    assert.equal(passage.verses.length, 1);
    assert.equal(
      existsSync(join(cacheDir, "html", "bsb", "john", "1.htm.gz")),
      true,
    );
  });

  it("respects numeric Retry-After headers capped by retryMaxDelayMs on 429 responses", async () => {
    const cacheDir = makeTempDir();
    const responses = [
      new Response("rate limited", {
        status: 429,
        headers: { "Retry-After": "2" },
      }),
      new Response("rate limited hard", {
        status: 429,
        headers: { "Retry-After": "999" },
      }),
      new Response(john1BsbHtml, { status: 200 }),
    ];
    let attempts = 0;
    const sleeps: number[] = [];

    const rateLimitedFetch: FetchLike = async () => {
      const res = responses[attempts]!;
      attempts += 1;
      return res;
    };

    const passage = await readPassage("John 1:1", {
      fetch: rateLimitedFetch,
      cacheDir,
      retryBaseDelayMs: 100,
      retryMaxDelayMs: 5000,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    assert.equal(attempts, 3);
    assert.deepEqual(sleeps, [2000, 5000]);
    assert.equal(passage.verses.length, 1);
  });

  it("fails cleanly with structured UPSTREAM_ERROR after exhausting retries on persistent 500 and does not cache", async () => {
    const cacheDir = makeTempDir();
    let attempts = 0;
    const sleeps: number[] = [];

    const always500: FetchLike = async () => {
      attempts += 1;
      return new Response("Internal Server Error", { status: 500 });
    };

    const io = createRecorder();
    const code = await runCli(["read", "John 1:1", "--json"], {
      fetch: always500,
      stdout: io.stdout,
      stderr: io.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
      retryBaseDelayMs: 50,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    assert.equal(code, 1);
    assert.equal(io.getStderr(), "");
    assert.equal(attempts, 4); // initial attempt + 3 retries
    assert.deepEqual(sleeps, [50, 100, 200]);

    const parsed = JSON.parse(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.code, "UPSTREAM_ERROR");
    assert.equal(typeof parsed.help, "string");
    assert.equal(
      existsSync(join(cacheDir, "html", "bsb", "john", "1.htm.gz")),
      false,
    );
  });

  it("fails immediately without retrying or caching on HTTP 404", async () => {
    const cacheDir = makeTempDir();
    let attempts = 0;
    const sleeps: number[] = [];

    const always404: FetchLike = async () => {
      attempts += 1;
      return new Response("Not Found", { status: 404 });
    };

    const io = createRecorder();
    const code = await runCli(["read", "John 2", "--json"], {
      fetch: always404,
      stdout: io.stdout,
      stderr: io.stderr,
      env: { BIBLEHUB_CACHE_DIR: cacheDir },
      retryBaseDelayMs: 50,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    assert.equal(code, 1);
    assert.equal(attempts, 1);
    assert.deepEqual(sleeps, []);

    const parsed = JSON.parse(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.code, "PASSAGE_NOT_FOUND");
    assert.equal(
      existsSync(join(cacheDir, "html", "bsb", "john", "2.htm.gz")),
      false,
    );
  });
});
