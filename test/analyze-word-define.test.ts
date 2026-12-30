import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import { analyzePassage, isBibleHubError } from "../src/index.js";
import type { FetchLike } from "../src/core/types.js";
import {
  createFixtureFetch,
  createTempCacheDir,
  loadFixtureHtml,
} from "./helpers/fixtures.js";

const john1_1Html = loadFixtureHtml("interlinear/john/1-1.htm");
const john1_2Html = loadFixtureHtml("interlinear/john/1-2.htm");
const genesis1_1Html = loadFixtureHtml("interlinear/genesis/1-1.htm");
const daniel2_4Html = loadFixtureHtml("interlinear/daniel/2-4.htm");
const greek3056Html = loadFixtureHtml("greek/3056.htm");
const greek2316Html = loadFixtureHtml("greek/2316.htm");
const hebrew7225Html = loadFixtureHtml("hebrew/7225.htm");
const hebrew1254Html = loadFixtureHtml("hebrew/1254.htm");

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

describe("biblehub analyze --word — NT Greek matching (John 1:1)", () => {
  it('matches "Word", "word", "logos", "Logos", "Λόγος", "λογος", and "ΛΟΓΟΣ" to all 3 G3056 tokens in John 1:1', async () => {
    for (const term of ["Word", "word", "logos", "Logos", "Λόγος", "λογος", "ΛΟΓΟΣ"]) {
      const localCache = createTempCacheDir();
      try {
        const recorded = createFixtureFetch({
          "/interlinear/john/1-1.htm": { body: john1_1Html },
        });

        const result = await analyzePassage("John 1:1", {
          word: term,
          fetch: recorded.fetch,
          env: localCache.env,
        });

        assert.equal(result.passage, "John 1:1");
        assert.equal(result.word, term);
        assert.equal(result.matched_tokens, 3, `Expected 3 matches for "${term}"`);
        assert.equal(result.verses.length, 1);
        assert.equal(result.verses[0]?.tokens.length, 3);
        assert.deepEqual(
          result.verses[0]?.tokens.map((t) => t.strongs),
          ["G3056", "G3056", "G3056"],
        );
        assert.equal(result.message, undefined);
        assert.equal(result.available_words, undefined);
      } finally {
        localCache.cleanup();
      }
    }
  });

  it('matches diacritic-stripped Greek script and transliteration ("arche", "archē", "αρχη", "ἀρχῇ", "beginning") via CLI', async () => {
    for (const term of ["arche", "archē", "αρχη", "ἀρχῇ", "beginning"]) {
      const recorded = createFixtureFetch({
        "/interlinear/john/1-1.htm": { body: john1_1Html },
      });
      const io = createRecorder();

      const code = await runCli(["analyze", "John 1:1", "--word", term], {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      });

      assert.equal(code, 0, `Expected exit 0 for --word "${term}"`);
      assert.equal(io.getStderr(), "");
      const decoded = decode(io.getStdout()) as {
        word: string;
        matched_tokens: number;
        verses: Array<{ tokens: Array<{ strongs: string; gloss: string }> }>;
      };
      assert.equal(decoded.word, term);
      assert.equal(decoded.matched_tokens, 1);
      assert.equal(decoded.verses[0]?.tokens.length, 1);
      assert.equal(decoded.verses[0]?.tokens[0]?.strongs, "G746");
      assert.equal(decoded.verses[0]?.tokens[0]?.gloss, "beginning");
    }
  });

  it('matches whole gloss words without substring false positives ("God" matches both Θεόν and Θεὸς; "In" matches "In [the]"; "begin" does not match "beginning")', async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1_1Html },
    });

    const godResult = await analyzePassage("John 1:1", {
      word: "God",
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(godResult.matched_tokens, 2);
    assert.deepEqual(
      godResult.verses[0]?.tokens.map((t) => t.surface),
      ["Θεόν", "Θεὸς"],
    );

    const inResult = await analyzePassage("John 1:1", {
      word: "In",
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(inResult.matched_tokens, 1);
    assert.equal(inResult.verses[0]?.tokens[0]?.strongs, "G1722");

    const partialResult = await analyzePassage("John 1:1", {
      word: "begin",
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(partialResult.matched_tokens, 0);
    assert.equal(partialResult.verses[0]?.tokens.length, 0);
  });
});

describe("biblehub analyze --word — OT Hebrew (Genesis 1:1) & Biblical Aramaic (Daniel 2:4)", () => {
  it('matches "bereshit", "beresit", "bə·rê·šîṯ", "בראשית", "בְּרֵאשִׁית", "beginning", and "In the beginning" to H7225 in Genesis 1:1', async () => {
    const recorded = createFixtureFetch({
      "/interlinear/genesis/1-1.htm": { body: genesis1_1Html },
    });

    for (const term of [
      "bereshit",
      "beresit",
      "bə·rê·šîṯ",
      "בראשית",
      "בְּרֵאשִׁית",
      "beginning",
      "In the beginning",
    ]) {
      const result = await analyzePassage("Genesis 1:1", {
        word: term,
        fetch: recorded.fetch,
        env: testCache.env,
      });

      assert.equal(result.matched_tokens, 1, `Expected 1 match for "${term}"`);
      assert.equal(result.verses[0]?.tokens[0]?.strongs, "H7225");
      assert.equal(result.verses[0]?.tokens[0]?.gloss, "In the beginning");
    }
  });

  it('matches "bara", "bā·rā", "בָּרָא", "ברא", and "created" ONLY to H1254 without false-matching בְּרֵאשִׁית', async () => {
    const recorded = createFixtureFetch({
      "/interlinear/genesis/1-1.htm": { body: genesis1_1Html },
    });

    for (const term of ["bara", "bā·rā", "בָּרָא", "ברא", "created"]) {
      const result = await analyzePassage("Genesis 1:1", {
        word: term,
        fetch: recorded.fetch,
        env: testCache.env,
      });

      assert.equal(result.matched_tokens, 1, `Expected 1 match for "${term}"`);
      assert.equal(result.verses[0]?.tokens[0]?.strongs, "H1254");
      assert.equal(result.verses[0]?.tokens[0]?.gloss, "created");
    }
  });

  it('matches Hebrew punctuation-stripped forms ("elohim", "אלהים", "haaretz", "haarets", "הארץ", "earth") in Genesis 1:1', async () => {
    const recorded = createFixtureFetch({
      "/interlinear/genesis/1-1.htm": { body: genesis1_1Html },
    });

    for (const term of ["elohim", "אלהים", "God"]) {
      const res = await analyzePassage("Genesis 1:1", {
        word: term,
        fetch: recorded.fetch,
        env: testCache.env,
      });
      assert.equal(res.matched_tokens, 1, `Expected 1 match for "${term}"`);
      assert.equal(res.verses[0]?.tokens[0]?.strongs, "H430");
    }

    for (const term of ["haaretz", "haarets", "הארץ", "earth"]) {
      const res = await analyzePassage("Genesis 1:1", {
        word: term,
        fetch: recorded.fetch,
        env: testCache.env,
      });
      assert.equal(res.matched_tokens, 1, `Expected 1 match for "${term}"`);
      assert.equal(res.verses[0]?.tokens[0]?.strongs, "H776");
    }
  });

  it('matches Biblical Aramaic tokens in Daniel 2:4 ("מלכא", "malka", "king", "chelma", "helma", "servants")', async () => {
    const recorded = createFixtureFetch({
      "/interlinear/daniel/2-4.htm": { body: daniel2_4Html },
    });

    for (const [term, expectedStrongs] of [
      ["מלכא", ["H4430"]],
      ["malka", ["H4430"]],
      ["king", ["H4428", "H4430"]],
      ["chelma", ["H2493"]],
      ["helma", ["H2493"]],
      ["servants", ["H5649"]],
    ] as const) {
      const res = await analyzePassage("Daniel 2:4", {
        word: term,
        fetch: recorded.fetch,
        env: testCache.env,
      });
      assert.equal(
        res.matched_tokens,
        expectedStrongs.length,
        `Expected ${expectedStrongs.length} match(es) for "${term}"`,
      );
      assert.deepEqual(
        res.verses[0]?.tokens.map((t) => t.strongs),
        [...expectedStrongs],
      );
    }
  });
});

describe("biblehub analyze --word — zero-match definitive empty state", () => {
  it('exits 0 with message, deduplicated available_words, and actionable help hint when --word matches zero tokens in John 1:1', async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1_1Html },
    });
    const io = createRecorder();

    const code = await runCli(["analyze", "John 1:1", "--word", "light"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");

    const decoded = decode(io.getStdout()) as {
      passage: string;
      word: string;
      matched_tokens: number;
      verses: Array<{ tokens: unknown[] }>;
      message?: string;
      available_words?: Array<{
        gloss: string;
        transliteration: string;
        surface: string;
        strongs: string;
      }>;
      help?: string;
    };

    assert.equal(decoded.passage, "John 1:1");
    assert.equal(decoded.word, "light");
    assert.equal(decoded.matched_tokens, 0);
    assert.deepEqual(decoded.verses[0]?.tokens, []);
    assert.ok(decoded.message && decoded.message.includes("0"));
    assert.ok(decoded.message.includes("light"));
    assert.ok(decoded.message.includes("John 1:1"));

    assert.ok(Array.isArray(decoded.available_words));
    assert.ok(decoded.available_words.length > 0);
    // Deduplicates repeated Word/Logos tokens while preserving distinct glosses/transliterations
    const wordEntries = decoded.available_words.filter(
      (w) => w.strongs === "G3056",
    );
    assert.equal(wordEntries.length, 1);
    assert.deepEqual(wordEntries[0], {
      gloss: "Word",
      transliteration: "Logos",
      surface: "Λόγος",
      strongs: "G3056",
    });
    assert.ok(
      decoded.available_words.some(
        (w) => w.gloss === "beginning" && w.transliteration === "archē",
      ),
    );
    assert.ok(
      decoded.available_words.some(
        (w) => w.gloss === "God" && w.transliteration === "Theos",
      ),
    );

    assert.equal(typeof decoded.help, "string");
    assert.ok(decoded.help!.includes("--word"));
    assert.ok(decoded.help!.includes('John 1:1'));
  });

  it("collects available_words across multi-verse ranges when zero tokens match (John 1:1-2)", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1_1Html },
      "/interlinear/john/1-2.htm": { body: john1_2Html },
    });

    const result = await analyzePassage("John 1:1-2", {
      word: "nonexistent",
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(result.matched_tokens, 0);
    assert.equal(result.verses.length, 2);
    assert.deepEqual(result.verses[0]?.tokens, []);
    assert.deepEqual(result.verses[1]?.tokens, []);
    assert.ok(result.message?.includes("John 1:1-2"));
    assert.ok(result.available_words && result.available_words.length > 0);
    // Includes token unique to John 1:2 (e.g. "He" / "Houtos" / G3778)
    assert.ok(result.available_words.some((w) => w.strongs === "G3778"));
  });
});

describe("biblehub analyze --word --define — deduplicated Lexicon Entry attachment", () => {
  it('fetches and attaches G3056 ONCE (not 3 times) for `biblehub analyze "John 1:1" --word "Word" --define` with default lexicon truncation', async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1_1Html },
      "/greek/3056.htm": { body: greek3056Html },
    });

    const io = createRecorder();
    const code = await runCli(
      ["analyze", "John 1:1", "--word", "Word", "--define"],
      {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      },
    );

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/interlinear/john/1-1.htm",
      "https://biblehub.com/greek/3056.htm",
    ]);

    const decoded = decode(io.getStdout()) as {
      passage: string;
      word: string;
      matched_tokens: number;
      verses: Array<{ tokens: Array<{ strongs: string }> }>;
      definitions?: Array<{
        strongs: string;
        language: string;
        summary?: { title?: string; transliteration?: string };
        helps_word_studies?: string;
        nas_concordance?: { translations: unknown[] };
        lexicon?: { source: string; text: string; total_chars: number; truncated?: boolean };
        topical_lexicon?: { text: string; total_chars: number; truncated?: boolean };
        help?: string[];
      }>;
    };

    assert.equal(decoded.passage, "John 1:1");
    assert.equal(decoded.word, "Word");
    assert.equal(decoded.matched_tokens, 3);
    assert.equal(decoded.verses[0]?.tokens.length, 3);

    assert.ok(Array.isArray(decoded.definitions));
    assert.equal(decoded.definitions.length, 1);
    const def = decoded.definitions[0]!;
    assert.equal(def.strongs, "G3056");
    assert.equal(def.language, "greek");
    assert.ok(def.summary?.transliteration?.includes("logos"));
    assert.ok(def.helps_word_studies && def.helps_word_studies.length > 0);
    assert.ok(def.nas_concordance && def.nas_concordance.translations.length > 0);

    // Respects default lexicon truncation (~1000 chars)
    assert.equal(def.lexicon?.source, "Thayer's Greek Lexicon");
    assert.equal(def.lexicon?.truncated, true);
    assert.ok(def.lexicon!.text.length <= 1000);
    assert.ok(def.lexicon!.total_chars > 1000);
    assert.equal(def.topical_lexicon?.truncated, true);
    assert.ok(def.topical_lexicon!.text.length <= 1000);
    assert.ok(def.topical_lexicon!.total_chars > 1000);
    assert.ok(Array.isArray(def.help) && def.help.length > 0);
  });

  it('deduplicates G2316 across inflected forms (Θεόν and Θεὸς) for --word "God" --define', async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1_1Html },
      "/greek/2316.htm": { body: greek2316Html },
    });

    const result = await analyzePassage("John 1:1", {
      word: "God",
      define: true,
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/interlinear/john/1-1.htm",
      "https://biblehub.com/greek/2316.htm",
    ]);
    assert.equal(result.matched_tokens, 2);
    assert.equal(result.definitions?.length, 1);
    assert.equal(result.definitions?.[0]?.strongs, "G2316");
    assert.equal(result.definitions?.[0]?.lexicon?.truncated, true);
  });

  it('attaches Hebrew Lexicon Entry with default truncation for Genesis 1:1 --word "bereshit" --define and --word "ברא" --define', async () => {
    const recorded = createFixtureFetch({
      "/interlinear/genesis/1-1.htm": { body: genesis1_1Html },
      "/hebrew/7225.htm": { body: hebrew7225Html },
      "/hebrew/1254.htm": { body: hebrew1254Html },
    });

    const bereshit = await analyzePassage("Genesis 1:1", {
      word: "bereshit",
      define: true,
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(bereshit.matched_tokens, 1);
    assert.equal(bereshit.definitions?.length, 1);
    assert.equal(bereshit.definitions?.[0]?.strongs, "H7225");
    assert.equal(bereshit.definitions?.[0]?.language, "hebrew");
    assert.equal(bereshit.definitions?.[0]?.lexicon?.source, "Brown-Driver-Briggs");
    assert.equal(bereshit.definitions?.[0]?.lexicon?.truncated, true);

    const bara = await analyzePassage("Genesis 1:1", {
      word: "ברא",
      define: true,
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(bara.matched_tokens, 1);
    assert.equal(bara.definitions?.length, 1);
    assert.equal(bara.definitions?.[0]?.strongs, "H1254");
    assert.equal(bara.definitions?.[0]?.lexicon?.truncated, true);
  });

  it("preserves first-seen Strong's order across distinct matched Strong's numbers and enforces max-2 concurrency", async () => {
    let inFlight = 0;
    let peakInFlight = 0;
    const routes: Record<string, string> = {
      "/interlinear/genesis/1-1.htm": genesis1_1Html,
      "/hebrew/7225.htm": hebrew7225Html,
      "/hebrew/8064.htm": hebrew1254Html,
      "/hebrew/776.htm": hebrew7225Html,
    };

    const delayedFetch: FetchLike = async (input) => {
      const pathname = new URL(
        typeof input === "string" ? input : input.toString(),
      ).pathname;
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 15));
      inFlight -= 1;
      const body = routes[pathname];
      if (!body) {
        return new Response("Not Found", { status: 404 });
      }
      return new Response(body, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    };

    // In Genesis 1:1, --word "the" matches H7225 ("In the beginning"), H8064 ("the heavens"), H776 ("the earth")
    const result = await analyzePassage("Genesis 1:1", {
      word: "the",
      define: true,
      fetch: delayedFetch,
      env: testCache.env,
    });

    assert.equal(result.matched_tokens, 3);
    assert.deepEqual(
      result.definitions?.map((d) => d.strongs),
      ["H7225", "H8064", "H776"],
    );
    assert.ok(
      peakInFlight <= 2,
      `Expected peak concurrency <= 2, saw ${peakInFlight}`,
    );
  });

  it("makes zero lexicon HTTP calls and exits 0 with empty state when --word matches zero tokens even with --define", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1_1Html },
      "/greek/3056.htm": { body: greek3056Html },
    });

    const io = createRecorder();
    const code = await runCli(
      ["analyze", "John 1:1", "--word", "light", "--define", "--json"],
      {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      },
    );

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/interlinear/john/1-1.htm",
    ]);

    const parsed = JSON.parse(io.getStdout()) as {
      matched_tokens: number;
      definitions?: unknown[];
      available_words?: unknown[];
      message?: string;
      help?: string;
    };
    assert.equal(parsed.matched_tokens, 0);
    assert.equal(parsed.definitions, undefined);
    assert.ok(Array.isArray(parsed.available_words) && parsed.available_words.length > 0);
    assert.ok(parsed.message?.includes("light"));
    assert.ok(parsed.help?.includes("--define"));
  });

  it("caches both interlinear and lexicon pages on repeat calls and refreshes both with --refresh", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1_1Html },
      "/greek/3056.htm": { body: greek3056Html },
    });

    await analyzePassage("John 1:1", {
      word: "Word",
      define: true,
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(recorded.requests.length, 2);

    // Repeat served entirely from cache
    await analyzePassage("John 1:1", {
      word: "logos",
      define: true,
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(recorded.requests.length, 2);

    // --refresh re-fetches both pages
    await analyzePassage("John 1:1", {
      word: "Word",
      define: true,
      refresh: true,
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(recorded.requests.length, 4);
  });

  it("respects --full for the verse range cap while keeping attached lexicon definitions truncated by default", async () => {
    const routes: Record<string, { body: string }> = {
      "/greek/3056.htm": { body: greek3056Html },
    };
    for (let v = 1; v <= 12; v++) {
      routes[`/interlinear/john/1-${v}.htm`] = { body: john1_1Html };
    }
    const recorded = createFixtureFetch(routes);

    const result = await analyzePassage("John 1:1-12", {
      word: "Word",
      define: true,
      full: true,
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(result.verses_returned, 12);
    assert.equal(result.matched_tokens, 36);
    assert.equal(result.definitions?.length, 1);
    assert.equal(result.definitions?.[0]?.strongs, "G3056");
    assert.equal(result.definitions?.[0]?.lexicon?.truncated, true);
    assert.equal(
      recorded.requests.filter((r) => r.includes("/greek/3056.htm")).length,
      1,
    );
  });
});

describe("biblehub analyze --word / --define — CLI validation and help", () => {
  it("rejects --define without --word (exit 2, zero HTTP calls) with actionable hint", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1_1Html },
    });

    const io = createRecorder();
    const code = await runCli(["analyze", "John 1:1", "--define"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 2);
    assert.equal(io.getStderr(), "");
    assert.equal(recorded.requests.length, 0);

    const decoded = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(decoded.code, "INVALID_ARGUMENT");
    assert.ok(String(decoded.error).includes("--define"));
    assert.ok(String(decoded.error).includes("--word"));
    assert.ok(String(decoded.help).includes("--word"));
    assert.ok(String(decoded.help).includes("biblehub define"));

    await assert.rejects(
      () =>
        analyzePassage("John 1:1", {
          define: true,
          fetch: recorded.fetch,
          env: testCache.env,
        }),
      (err: unknown) =>
        isBibleHubError(err) &&
        err.code === "INVALID_ARGUMENT" &&
        err.exitCode === 2,
    );
    assert.equal(recorded.requests.length, 0);
  });

  it("rejects empty or whitespace-only --word values (exit 2, zero HTTP calls)", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1_1Html },
    });

    const ioSpace = createRecorder();
    const codeSpace = await runCli(["analyze", "John 1:1", "--word", "   "], {
      fetch: recorded.fetch,
      stdout: ioSpace.stdout,
      stderr: ioSpace.stderr,
      env: testCache.env,
    });
    assert.equal(codeSpace, 2);
    assert.equal(ioSpace.getStderr(), "");
    const decodedSpace = decode(ioSpace.getStdout()) as Record<string, unknown>;
    assert.equal(decodedSpace.code, "INVALID_ARGUMENT");

    await assert.rejects(
      () =>
        analyzePassage("John 1:1", {
          word: "   ",
          fetch: recorded.fetch,
          env: testCache.env,
        }),
      (err: unknown) =>
        isBibleHubError(err) &&
        err.code === "INVALID_ARGUMENT" &&
        err.exitCode === 2,
    );
    assert.equal(recorded.requests.length, 0);
  });

  it("advertises --word and --define in `biblehub analyze --help` and unknown-flag hints", async () => {
    const recorded = createFixtureFetch({});

    const ioHelp = createRecorder();
    const codeHelp = await runCli(["analyze", "--help"], {
      fetch: recorded.fetch,
      stdout: ioHelp.stdout,
      stderr: ioHelp.stderr,
    });
    assert.equal(codeHelp, 0);
    assert.equal(ioHelp.getStderr(), "");
    const helpOut = decode(ioHelp.getStdout()) as {
      flags: Array<{ flag: string }>;
      examples: string[];
    };
    const flagNames = helpOut.flags.map((f) => f.flag);
    assert.ok(flagNames.some((f) => f.startsWith("--word")));
    assert.ok(flagNames.includes("--define"));
    assert.ok(helpOut.examples.some((ex) => ex.includes("--word") && ex.includes("--define")));

    const ioBogus = createRecorder();
    const codeBogus = await runCli(["analyze", "John 1:1", "--bogus"], {
      fetch: recorded.fetch,
      stdout: ioBogus.stdout,
      stderr: ioBogus.stderr,
    });
    assert.equal(codeBogus, 2);
    const bogusOut = decode(ioBogus.getStdout()) as Record<string, unknown>;
    assert.ok(String(bogusOut.help).includes("--word"));
    assert.ok(String(bogusOut.help).includes("--define"));
    assert.equal(recorded.requests.length, 0);
  });
});
