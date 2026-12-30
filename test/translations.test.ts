import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import {
  findTranslationByUrlSlug,
  isBibleHubError,
  readPassage,
  resolveTranslation,
  TRANSLATIONS,
} from "../src/index.js";
import {
  createFixtureFetch,
  createTempCacheDir,
  loadFixtureHtml,
} from "./helpers/fixtures.js";

const john1KjvHtml = loadFixtureHtml("kjv/john/1.htm");
const john1BsbHtml = loadFixtureHtml("bsb/john/1.htm");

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

describe("Translation registry and alias resolution", () => {
  it("contains all 46 verified BibleHub translations with canonical slugs, names, and testament coverage", () => {
    assert.equal(TRANSLATIONS.length, 46);
    const full = TRANSLATIONS.filter((t) => t.coverage === "full");
    const nt = TRANSLATIONS.filter((t) => t.coverage === "nt");
    const ot = TRANSLATIONS.filter((t) => t.coverage === "ot");
    assert.equal(full.length, 36);
    assert.equal(nt.length, 8);
    assert.equal(ot.length, 2);
  });

  it("resolves NASB and Weymouth aliases accurately while preserving direct URL slug lookup", () => {
    assert.equal(resolveTranslation("nasb").slug, "nasb_");
    assert.equal(resolveTranslation("NASB").slug, "nasb_");
    assert.equal(resolveTranslation("nasb2020").slug, "nasb_");
    assert.equal(resolveTranslation("nasb_").slug, "nasb_");
    assert.equal(resolveTranslation("nasb").code, "NASB");

    assert.equal(resolveTranslation("nasb95").slug, "nasb");
    assert.equal(resolveTranslation("nasb1995").slug, "nasb");
    assert.equal(resolveTranslation("nasb95").code, "NASB95");

    assert.equal(resolveTranslation("nasb77").slug, "nasb77");
    assert.equal(resolveTranslation("nasb1977").slug, "nasb77");

    assert.equal(resolveTranslation("weymouth").slug, "wey");
    assert.equal(resolveTranslation("wey").slug, "wey");
    assert.equal(resolveTranslation("wey").coverage, "nt");

    assert.equal(resolveTranslation("jps").coverage, "ot");
    assert.equal(resolveTranslation("lxx").slug, "sep");
    assert.equal(resolveTranslation("sep").coverage, "ot");

    // Direct URL slug lookup distinguishes /nasb/ (1995) vs /nasb_/ (2020)
    assert.equal(findTranslationByUrlSlug("nasb")?.code, "NASB95");
    assert.equal(findTranslationByUrlSlug("nasb_")?.code, "NASB");
  });

  it("resolves defaults in order: explicit arg -> BIBLEHUB_TRANSLATION env -> bsb", () => {
    assert.equal(resolveTranslation(undefined, {}).slug, "bsb");
    assert.equal(resolveTranslation(undefined, { BIBLEHUB_TRANSLATION: "kjv" }).slug, "kjv");
    assert.equal(resolveTranslation(undefined, { BIBLEHUB_TRANSLATION: "nasb" }).slug, "nasb_");
    assert.equal(resolveTranslation("esv", { BIBLEHUB_TRANSLATION: "kjv" }).slug, "esv");
  });

  it("throws UNKNOWN_TRANSLATION (exit 2) for unrecognized translation slugs", () => {
    assert.throws(
      () => resolveTranslation("nonexistent_bible"),
      (err: unknown) =>
        isBibleHubError(err) &&
        err.code === "UNKNOWN_TRANSLATION" &&
        err.exitCode === 2 &&
        typeof err.help === "string",
    );
  });
});

describe("CLI --translation, BIBLEHUB_TRANSLATION env, and home view", () => {
  it("uses BIBLEHUB_TRANSLATION when --translation is omitted and lets --translation override it", async () => {
    const recorded = createFixtureFetch({
      "/kjv/john/1.htm": { body: john1KjvHtml },
      "/bsb/john/1.htm": { body: john1BsbHtml },
    });

    const ioEnv = createRecorder();
    const codeEnv = await runCli(["read", "John 1:1"], {
      fetch: recorded.fetch,
      stdout: ioEnv.stdout,
      stderr: ioEnv.stderr,
      env: { ...testCache.env, BIBLEHUB_TRANSLATION: "kjv" },
    });

    assert.equal(codeEnv, 0);
    assert.equal(ioEnv.getStderr(), "");
    const decodedEnv = decode(ioEnv.getStdout()) as Record<string, unknown>;
    assert.equal(decodedEnv.translation, "KJV");
    assert.equal(decodedEnv.translation_name, "King James Bible");

    const ioOverride = createRecorder();
    const codeOverride = await runCli(["read", "John 1:1", "--translation", "bsb"], {
      fetch: recorded.fetch,
      stdout: ioOverride.stdout,
      stderr: ioOverride.stderr,
      env: { ...testCache.env, BIBLEHUB_TRANSLATION: "kjv" },
    });

    assert.equal(codeOverride, 0);
    const decodedOverride = decode(ioOverride.getStdout()) as Record<string, unknown>;
    assert.equal(decodedOverride.translation, "BSB");
    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/kjv/john/1.htm",
      "https://biblehub.com/bsb/john/1.htm",
    ]);
  });

  it("rejects unknown --translation with UNKNOWN_TRANSLATION (exit 2) and zero HTTP calls", async () => {
    const recorded = createFixtureFetch({});
    const io = createRecorder();

    const code = await runCli(["read", "John 1:1", "--translation", "bogus"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
    });

    assert.equal(code, 2);
    assert.equal(recorded.requests.length, 0);
    assert.equal(io.getStderr(), "");
    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.code, "UNKNOWN_TRANSLATION");
    assert.equal(typeof parsed.help, "string");
  });

  it("reflects BIBLEHUB_TRANSLATION in the no-args home view and documents --translation in read --help", async () => {
    const ioHome = createRecorder();
    const homeCode = await runCli([], {
      stdout: ioHome.stdout,
      stderr: ioHome.stderr,
      binPath: "/Users/alice/bin/biblehub",
      homeDir: "/Users/alice",
      env: { BIBLEHUB_TRANSLATION: "esv" },
    });

    assert.equal(homeCode, 0);
    const home = decode(ioHome.getStdout()) as Record<string, unknown>;
    assert.equal(home.default_translation, "ESV");

    const ioHelp = createRecorder();
    const helpCode = await runCli(["read", "--help"], {
      stdout: ioHelp.stdout,
      stderr: ioHelp.stderr,
    });

    assert.equal(helpCode, 0);
    const help = decode(ioHelp.getStdout()) as Record<string, unknown>;
    const flags = help.flags as Array<Record<string, unknown>>;
    assert.ok(flags.some((f) => String(f.flag).includes("--translation")));
  });

  it("reads passage via core readPassage with explicit translation option", async () => {
    const recorded = createFixtureFetch({
      "/kjv/john/1.htm": { body: john1KjvHtml },
    });
    const passage = await readPassage("John 1:1-5", {
      translation: "kjv",
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(passage.translation, "KJV");
    assert.equal(passage.translation_name, "King James Bible");
    assert.equal(passage.verses.length, 5);
  });
});
