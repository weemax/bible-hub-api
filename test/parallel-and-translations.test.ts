import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import {
  isBibleHubError,
  listTranslations,
  readParallelPassage,
} from "../src/index.js";
import {
  createFixtureFetch,
  createTempCacheDir,
  loadFixtureHtml,
} from "./helpers/fixtures.js";

const john1v1ParallelHtml = loadFixtureHtml("john/1-1.htm");
const genesis1v1ParallelHtml = loadFixtureHtml("genesis/1-1.htm");

let testCache: ReturnType<typeof createTempCacheDir>;

beforeEach(() => {
  testCache = createTempCacheDir();
});

afterEach(() => {
  testCache.cleanup();
});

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

describe("readParallelPassage — real parallel verse HTML fixtures", () => {
  it("fetches /john/1-1.htm, parses all 43 unique NT renderings cleanly, deduplicates blb/wey, skips nav/vheading2, and handles <bld>", async () => {
    const recorded = createFixtureFetch({
      "/john/1-1.htm": { body: john1v1ParallelHtml },
    });

    const parallel = await readParallelPassage("John 1:1", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual(recorded.requests, ["https://biblehub.com/john/1-1.htm"]);
    assert.equal(parallel.passage, "John 1:1");
    assert.equal(parallel.count, 43);
    assert.equal(parallel.translations.length, 43);

    // Every slug is unique (blb and wey deduplicated preserving first occurrence)
    const slugs = parallel.translations.map((t) => t.slug);
    assert.equal(new Set(slugs).size, 43);
    assert.equal(slugs.filter((s) => s === "blb").length, 1);
    assert.equal(slugs.filter((s) => s === "wey").length, 1);

    // Navigation buttons ("More Translations" / "Multilingual") excluded
    assert.ok(!slugs.includes("parallel"));
    assert.ok(!slugs.includes("multi"));

    // Verify key translations and NASB 2020 vs NASB 1995 canonical slugs
    assert.deepEqual(parallel.translations[0], {
      slug: "niv",
      name: "New International Version",
      text: "In the beginning was the Word, and the Word was with God, and the Word was God.",
    });

    const bySlug = new Map(parallel.translations.map((t) => [t.slug, t]));
    assert.deepEqual(bySlug.get("bsb"), {
      slug: "bsb",
      name: "Berean Standard Bible",
      text: "In the beginning was the Word, and the Word was with God, and the Word was God.",
    });
    assert.deepEqual(bySlug.get("nasb_"), {
      slug: "nasb_",
      name: "New American Standard Bible",
      text: "In the beginning was the Word, and the Word was with God, and the Word was God.",
    });
    assert.deepEqual(bySlug.get("nasb"), {
      slug: "nasb",
      name: "NASB 1995",
      text: "In the beginning was the Word, and the Word was with God, and the Word was God.",
    });
    assert.equal(bySlug.get("nasb77")?.name, "NASB 1977");
    assert.equal(bySlug.get("lsb")?.name, "Legacy Standard Bible");

    // Verify <div class="vheading2"> headers did NOT bleed into preceding verses
    assert.equal(
      bySlug.get("wey")?.text,
      "In the beginning was the Word, and the Word was with God, and the Word was God.",
    );
    assert.equal(
      bySlug.get("web")?.text,
      "In the beginning was the Word, and the Word was with God, and the Word was God.",
    );
    assert.equal(
      bySlug.get("slt")?.text,
      "In the beginning was the Word, and the Word was with God, and God was the Word.",
    );
    assert.equal(
      bySlug.get("aramaic-plain-english")?.text,
      "In the origin The Word had been existing and That Word had been existing with God and That Word was himself God.",
    );
    for (const item of parallel.translations) {
      assert.ok(
        !item.text.includes("Majority Text Translations") &&
          !item.text.includes("Literal Translations") &&
          !item.text.includes("Catholic Translations") &&
          !item.text.includes("Translations from Aramaic") &&
          !item.text.includes("NT Translations"),
        `Category heading bled into ${item.slug}: ${item.text}`,
      );
    }

    // Verify non-standard <bld>In</bld> tag in Worsley NT is preserved cleanly
    assert.deepEqual(bySlug.get("worsley"), {
      slug: "worsley",
      name: "Worsley New Testament",
      text: "In the beginning was the Word, and the Word was with God, and the Word was God.",
    });
  });

  it("fetches /genesis/1-1.htm and parses all 38 unique OT renderings including hpbt, jps, and sep", async () => {
    const recorded = createFixtureFetch({
      "/genesis/1-1.htm": { body: genesis1v1ParallelHtml },
    });

    const parallel = await readParallelPassage("Gen 1:1", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/genesis/1-1.htm",
    ]);
    assert.equal(parallel.passage, "Genesis 1:1");
    assert.equal(parallel.count, 38);
    assert.equal(parallel.translations.length, 38);

    const bySlug = new Map(parallel.translations.map((t) => [t.slug, t]));
    assert.deepEqual(bySlug.get("hpbt"), {
      slug: "hpbt",
      name: "Peshitta Holy Bible Translated",
      text: "In the beginning God created the Heavens and the Earth.",
    });
    assert.deepEqual(bySlug.get("jps"), {
      slug: "jps",
      name: "JPS Tanakh 1917",
      text: "In the beginning God created the heaven and the earth.",
    });
    assert.deepEqual(bySlug.get("sep"), {
      slug: "sep",
      name: "Brenton Septuagint Translation",
      text: "In the beginning God made the heaven and the earth.",
    });
    for (const item of parallel.translations) {
      assert.ok(
        !item.text.includes("OT Translations"),
        `Category heading bled into ${item.slug}: ${item.text}`,
      );
    }
  });

  it("caches fetched parallel pages permanently on disk and supports refresh", async () => {
    const recorded = createFixtureFetch({
      "/john/1-1.htm": { body: john1v1ParallelHtml },
    });

    const first = await readParallelPassage("John 1:1", {
      fetch: recorded.fetch,
      env: testCache.env,
    });
    const second = await readParallelPassage("Jn 1:1", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(recorded.requests.length, 1);
    assert.deepEqual(second, first);

    const refreshed = await readParallelPassage("John 1:1", {
      fetch: recorded.fetch,
      env: testCache.env,
      refresh: true,
    });

    assert.equal(recorded.requests.length, 2);
    assert.deepEqual(refreshed, first);
  });

  it("throws PASSAGE_NOT_FOUND (exit 1) on HTTP 404 and PARSE_ERROR (exit 1) on empty or missing #par", async () => {
    const recorded404 = createFixtureFetch({});
    await assert.rejects(
      () =>
        readParallelPassage("John 1:99", {
          fetch: recorded404.fetch,
          env: testCache.env,
        }),
      (err: unknown) =>
        isBibleHubError(err) &&
        err.code === "PASSAGE_NOT_FOUND" &&
        err.exitCode === 1,
    );

    const recordedEmpty = createFixtureFetch({
      "/john/1-1.htm": {
        body: '<html><body><div id="par"><div class="vheading2">Empty</div></div></body></html>',
      },
    });
    await assert.rejects(
      () =>
        readParallelPassage("John 1:1", {
          fetch: recordedEmpty.fetch,
          env: testCache.env,
        }),
      (err: unknown) =>
        isBibleHubError(err) &&
        err.code === "PARSE_ERROR" &&
        err.exitCode === 1,
    );

    const recordedNoContainer = createFixtureFetch({
      "/john/1-2.htm": {
        body: "<html><body><div>No parallel container</div></body></html>",
      },
    });
    await assert.rejects(
      () =>
        readParallelPassage("John 1:2", {
          fetch: recordedNoContainer.fetch,
          env: testCache.env,
        }),
      (err: unknown) =>
        isBibleHubError(err) &&
        err.code === "PARSE_ERROR" &&
        err.exitCode === 1,
    );
  });
});

describe("CLI `biblehub read --parallel` — output, caching, and validation", () => {
  it('outputs clean TOON and identical JSON for `biblehub read "John 1:1" --parallel` and caches repeat calls', async () => {
    const recorded = createFixtureFetch({
      "/john/1-1.htm": { body: john1v1ParallelHtml },
    });

    const ioToon = createRecorder();
    const codeToon = await runCli(["read", "John 1:1", "--parallel"], {
      fetch: recorded.fetch,
      stdout: ioToon.stdout,
      stderr: ioToon.stderr,
      env: { ...testCache.env, BIBLEHUB_TRANSLATION: "esv" },
    });

    assert.equal(codeToon, 0);
    assert.equal(ioToon.getStderr(), "");
    assert.deepEqual(recorded.requests, ["https://biblehub.com/john/1-1.htm"]);

    const decodedToon = decode(ioToon.getStdout()) as Record<string, unknown>;
    assert.equal(decodedToon.passage, "John 1:1");
    assert.equal(decodedToon.count, 43);
    const translations = decodedToon.translations as Array<Record<string, unknown>>;
    assert.equal(translations.length, 43);
    assert.deepEqual(translations[0], {
      slug: "niv",
      name: "New International Version",
      text: "In the beginning was the Word, and the Word was with God, and the Word was God.",
    });

    // Repeat call with --json hits the permanent disk cache (zero extra fetch calls)
    const ioJson = createRecorder();
    const codeJson = await runCli(["read", "John 1:1", "--parallel", "--json"], {
      fetch: recorded.fetch,
      stdout: ioJson.stdout,
      stderr: ioJson.stderr,
      env: testCache.env,
    });

    assert.equal(codeJson, 0);
    assert.equal(ioJson.getStderr(), "");
    assert.equal(recorded.requests.length, 1);
    const parsedJson = JSON.parse(ioJson.getStdout()) as Record<string, unknown>;
    assert.deepEqual(parsedJson, decodedToon);

    // --refresh bypasses cache and re-fetches /john/1-1.htm
    const ioRefresh = createRecorder();
    const codeRefresh = await runCli(
      ["read", "John 1:1", "--parallel", "--refresh"],
      {
        fetch: recorded.fetch,
        stdout: ioRefresh.stdout,
        stderr: ioRefresh.stderr,
        env: testCache.env,
      },
    );

    assert.equal(codeRefresh, 0);
    assert.equal(recorded.requests.length, 2);
  });

  it('accepts single-chapter shorthand verse like `biblehub read "Jude 4" --parallel`', async () => {
    const recorded = createFixtureFetch({
      "/jude/1-4.htm": { body: john1v1ParallelHtml },
    });
    const io = createRecorder();

    const code = await runCli(["read", "Jude 4", "--parallel"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 0);
    assert.deepEqual(recorded.requests, ["https://biblehub.com/jude/1-4.htm"]);
    const decoded = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(decoded.passage, "Jude 1:4");
  });

  it("rejects whole chapters and multi-verse ranges with --parallel using exit code 2, INVALID_REFERENCE, zero HTTP calls, and a single-verse hint", async () => {
    const recorded = createFixtureFetch({});

    for (const nonSingleVerse of ["John 1", "John 1:1-5", "Jude 1", "Jude 1-5"]) {
      const io = createRecorder();
      const code = await runCli(["read", nonSingleVerse, "--parallel"], {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      });

      assert.equal(code, 2, `Expected exit 2 for "${nonSingleVerse}" --parallel`);
      assert.equal(io.getStderr(), "");
      const parsed = decode(io.getStdout()) as Record<string, unknown>;
      assert.equal(parsed.code, "INVALID_REFERENCE");
      assert.ok(
        String(parsed.error).toLowerCase().includes("single verse"),
        `Expected single-verse message, got: ${String(parsed.error)}`,
      );
      assert.ok(
        String(parsed.help).includes("--parallel"),
        `Expected actionable --parallel hint, got: ${String(parsed.help)}`,
      );
    }

    assert.equal(recorded.requests.length, 0);
  });

  it("rejects combining --parallel with --translation using exit code 2 and zero HTTP calls", async () => {
    const recorded = createFixtureFetch({});
    const io = createRecorder();

    const code = await runCli(
      ["read", "John 1:1", "--parallel", "--translation", "esv"],
      {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      },
    );

    assert.equal(code, 2);
    assert.equal(recorded.requests.length, 0);
    assert.equal(io.getStderr(), "");
    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.ok(String(parsed.error).includes("--parallel"));
    assert.ok(String(parsed.error).includes("--translation"));
    assert.equal(typeof parsed.help, "string");
  });

  it("documents --parallel in `biblehub read --help`", async () => {
    const io = createRecorder();
    const code = await runCli(["read", "--help"], {
      stdout: io.stdout,
      stderr: io.stderr,
    });

    assert.equal(code, 0);
    const help = decode(io.getStdout()) as Record<string, unknown>;
    const flags = help.flags as Array<Record<string, unknown>>;
    assert.ok(flags.some((f) => String(f.flag).includes("--parallel")));
  });
});

describe("listTranslations() and CLI `biblehub translations` catalog", () => {
  it("exports listTranslations() returning a defensive copy of all 46 supported translations", () => {
    const first = listTranslations();
    assert.equal(first.length, 46);

    const nasb2020 = first.find((t) => t.slug === "nasb_");
    assert.deepEqual(nasb2020, {
      slug: "nasb_",
      code: "NASB",
      name: "New American Standard Bible",
      coverage: "full",
      aliases: ["nasb", "nasb2020", "nasb20"],
    });

    // Mutating the returned list/aliases does not affect subsequent calls
    first.pop();
    const second = listTranslations();
    assert.equal(second.length, 46);
  });

  it("outputs all 46 translations with slug, name, coverage, and aliases in TOON and identical JSON with zero HTTP calls", async () => {
    const recorded = createFixtureFetch({});

    const ioToon = createRecorder();
    const codeToon = await runCli(["translations"], {
      fetch: recorded.fetch,
      stdout: ioToon.stdout,
      stderr: ioToon.stderr,
      env: { BIBLEHUB_TRANSLATION: "esv" },
    });

    assert.equal(codeToon, 0);
    assert.equal(ioToon.getStderr(), "");
    assert.equal(recorded.requests.length, 0);

    const decodedToon = decode(ioToon.getStdout()) as Record<string, unknown>;
    assert.equal(decodedToon.default_translation, "ESV");
    assert.equal(decodedToon.count, 46);

    const rows = decodedToon.translations as Array<Record<string, unknown>>;
    assert.equal(rows.length, 46);

    const bySlug = new Map(rows.map((r) => [String(r.slug), r]));
    assert.deepEqual(bySlug.get("bsb"), {
      slug: "bsb",
      name: "Berean Standard Bible",
      coverage: "full",
      aliases: [],
    });
    assert.deepEqual(bySlug.get("nasb_"), {
      slug: "nasb_",
      name: "New American Standard Bible",
      coverage: "full",
      aliases: ["nasb", "nasb2020", "nasb20"],
    });
    assert.deepEqual(bySlug.get("nasb"), {
      slug: "nasb",
      name: "NASB 1995",
      coverage: "full",
      aliases: ["nasb95", "nasb1995"],
    });
    assert.deepEqual(bySlug.get("wey"), {
      slug: "wey",
      name: "Weymouth New Testament",
      coverage: "nt",
      aliases: ["weymouth", "wnt"],
    });
    assert.deepEqual(bySlug.get("jps"), {
      slug: "jps",
      name: "JPS Tanakh 1917",
      coverage: "ot",
      aliases: ["jps1917"],
    });
    assert.ok(Array.isArray(decodedToon.help));
    assert.ok((decodedToon.help as unknown[]).length >= 1);

    const ioJson = createRecorder();
    const codeJson = await runCli(["translations", "--json"], {
      fetch: recorded.fetch,
      stdout: ioJson.stdout,
      stderr: ioJson.stderr,
      env: { BIBLEHUB_TRANSLATION: "esv" },
    });

    assert.equal(codeJson, 0);
    assert.equal(ioJson.getStderr(), "");
    const parsedJson = JSON.parse(ioJson.getStdout()) as Record<string, unknown>;
    assert.deepEqual(parsedJson, decodedToon);
  });

  it("supports `biblehub translations --help` and rejects unknown flags or extra positional args with exit code 2", async () => {
    const ioHelp = createRecorder();
    const helpCode = await runCli(["translations", "--help"], {
      stdout: ioHelp.stdout,
      stderr: ioHelp.stderr,
    });
    assert.equal(helpCode, 0);
    const help = decode(ioHelp.getStdout()) as Record<string, unknown>;
    assert.equal(help.command, "biblehub translations");

    const ioUnknownFlag = createRecorder();
    const flagCode = await runCli(["translations", "--bogus"], {
      stdout: ioUnknownFlag.stdout,
      stderr: ioUnknownFlag.stderr,
    });
    assert.equal(flagCode, 2);
    const flagErr = decode(ioUnknownFlag.getStdout()) as Record<string, unknown>;
    assert.ok(String(flagErr.error).includes("--bogus"));
    assert.ok(String(flagErr.help).includes("--json"));

    const ioExtraArg = createRecorder();
    const argCode = await runCli(["translations", "extra"], {
      stdout: ioExtraArg.stdout,
      stderr: ioExtraArg.stderr,
    });
    assert.equal(argCode, 2);
    const argErr = decode(ioExtraArg.getStdout()) as Record<string, unknown>;
    assert.ok(String(argErr.error).includes("extra"));
  });

  it("surfaces `translations` in top-level --help and the no-args home view", async () => {
    const ioTopHelp = createRecorder();
    const topCode = await runCli(["--help"], {
      stdout: ioTopHelp.stdout,
      stderr: ioTopHelp.stderr,
    });
    assert.equal(topCode, 0);
    const topHelp = decode(ioTopHelp.getStdout()) as Record<string, unknown>;
    const commands = topHelp.commands as Array<Record<string, unknown>>;
    assert.ok(commands.some((c) => c.name === "translations"));

    const ioHome = createRecorder();
    const homeCode = await runCli([], {
      stdout: ioHome.stdout,
      stderr: ioHome.stderr,
      binPath: "/Users/alice/bin/biblehub",
      homeDir: "/Users/alice",
    });
    assert.equal(homeCode, 0);
    const home = decode(ioHome.getStdout()) as Record<string, unknown>;
    const nextSteps = home.help as string[];
    assert.ok(nextSteps.some((line) => line.includes("biblehub translations")));
  });
});
