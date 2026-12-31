import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  getCacheStatus,
  readPassage,
  resolveCacheDir,
} from "../src/index.js";
import {
  assertDrift,
  createLiveCacheSession,
  withLiveCache,
} from "../live/cache-env.js";
import {
  createFixtureFetch,
  findRepoRoot,
  loadFixtureHtml,
} from "./helpers/fixtures.js";

const repoRoot = findRepoRoot(import.meta.dirname);
const john1BsbHtml = loadFixtureHtml("bsb/john/1.htm");

describe("live smoke test isolation from default offline suites", () => {
  it("places live smoke test outside test/ and keeps default npm test, bun test, and dist/ completely isolated", () => {
    const pkg = JSON.parse(
      readFileSync(resolve(repoRoot, "package.json"), "utf8"),
    ) as { scripts: Record<string, string> };

    assert.equal(
      typeof pkg.scripts["test:live"],
      "string",
      "package.json must define a test:live script",
    );
    assert.ok(
      pkg.scripts["test:live"]!.includes("live/smoke.test.js"),
      `Expected test:live to execute dist-test/live/smoke.test.js, got: ${pkg.scripts["test:live"]}`,
    );

    // Default npm test must only glob dist-test/test/**/*.test.js (never live/)
    assert.ok(
      pkg.scripts["test"]?.includes("dist-test/test/**/*.test.js"),
      `Expected default test script to scope strictly to dist-test/test/**/*.test.js, got: ${pkg.scripts["test"]}`,
    );
    assert.ok(
      !pkg.scripts["test"]?.includes("live"),
      "Default npm test script must never reference live/",
    );

    // bunfig.toml must keep bun test rooted strictly under test/
    const bunfig = readFileSync(resolve(repoRoot, "bunfig.toml"), "utf8");
    assert.match(bunfig, /root\s*=\s*"test"/);

    // tsconfig.build.json must never compile live/ into dist/
    const tsconfigBuild = JSON.parse(
      readFileSync(resolve(repoRoot, "tsconfig.build.json"), "utf8"),
    ) as { include: string[] };
    assert.deepEqual(tsconfigBuild.include, ["src/**/*.ts"]);

    // tsconfig.test.json must typecheck and compile live/ alongside src/ and test/
    const tsconfigTest = JSON.parse(
      readFileSync(resolve(repoRoot, "tsconfig.test.json"), "utf8"),
    ) as { include: string[] };
    assert.ok(
      tsconfigTest.include.includes("live/**/*.ts"),
      `Expected tsconfig.test.json to include live/**/*.ts, got: ${JSON.stringify(tsconfigTest.include)}`,
    );

    // Live smoke test file exists outside test/
    assert.equal(
      existsSync(resolve(repoRoot, "live", "smoke.test.ts")),
      true,
      "Expected live/smoke.test.ts to exist outside test/",
    );
  });
});

describe("live temp cache session & drift diagnostic helpers (offline)", () => {
  it("isolates BIBLEHUB_CACHE_DIR from the user's real cache and cleans up after writes (zero outbound network)", async () => {
    const defaultUserCacheDir = resolveCacheDir({ env: {} });
    const session = createLiveCacheSession("biblehub-live-isolation-test-");

    try {
      assert.equal(existsSync(session.dir), true);
      assert.notEqual(session.dir, defaultUserCacheDir);
      assert.equal(resolveCacheDir({ env: session.env }), session.dir);

      const recorded = createFixtureFetch({
        "/bsb/john/1.htm": { body: john1BsbHtml },
      });

      const passage = await readPassage("John 1:1", {
        fetch: recorded.fetch,
        env: session.env,
      });
      assert.equal(passage.verses.length, 1);

      const status = await getCacheStatus({ env: session.env });
      assert.equal(status.cache_dir, session.dir);
      assert.equal(status.page_count, 1);
      assert.ok(status.total_bytes > 0);
    } finally {
      session.cleanup();
    }

    assert.equal(
      existsSync(session.dir),
      false,
      "Expected temp cache dir to be completely removed after cleanup()",
    );
    // Cleanup is idempotent
    assert.doesNotThrow(() => session.cleanup());
  });

  it("cleans up the isolated temp cache directory even when the live test callback throws", async () => {
    let capturedDir = "";

    await assert.rejects(
      () =>
        withLiveCache(async (session) => {
          capturedDir = session.dir;
          assert.equal(existsSync(capturedDir), true);

          const recorded = createFixtureFetch({
            "/bsb/john/1.htm": { body: john1BsbHtml },
          });
          await readPassage("John 1:1", {
            fetch: recorded.fetch,
            env: session.env,
          });

          throw new Error("simulated live smoke failure");
        }, "biblehub-live-throw-test-"),
      /simulated live smoke failure/,
    );

    assert.notEqual(capturedDir, "");
    assert.equal(
      existsSync(capturedDir),
      false,
      "Temp cache dir must be deleted even when the live test throws",
    );
  });

  it("emits clear upstream HTML drift diagnostics when an assertion fails", () => {
    assert.doesNotThrow(() =>
      assertDrift(true, "read John 1 (BSB)", "should not fail"),
    );

    assert.throws(
      () =>
        assertDrift(
          false,
          "define G3056 (/greek/3056.htm)",
          "Expected Thayer's Greek Lexicon section with > 1000 chars, got undefined",
        ),
      (err: unknown) => {
        assert.ok(err instanceof assert.AssertionError);
        assert.ok(err.message.includes("BibleHub HTML drift detected"));
        assert.ok(err.message.includes("define G3056 (/greek/3056.htm)"));
        assert.ok(
          err.message.includes(
            "Expected Thayer's Greek Lexicon section with > 1000 chars",
          ),
        );
        return true;
      },
    );
  });
});
