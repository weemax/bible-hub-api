import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import { analyzePassage } from "../src/index.js";
import type { FetchLike } from "../src/core/types.js";
import { createRecorder } from "./helpers/cli.js";
import {
  createFixtureFetch,
  createTempCacheDir,
  loadFixtureHtml,
} from "./helpers/fixtures.js";

const john1_1Html = loadFixtureHtml("interlinear/john/1-1.htm");
const john1_2Html = loadFixtureHtml("interlinear/john/1-2.htm");
const john1_3Html = loadFixtureHtml("interlinear/john/1-3.htm");
const genesis1_1Html = loadFixtureHtml("interlinear/genesis/1-1.htm");
const daniel2_4Html = loadFixtureHtml("interlinear/daniel/2-4.htm");
const jude1_1Html = loadFixtureHtml("interlinear/jude/1-1.htm");

let testCache: ReturnType<typeof createTempCacheDir>;

beforeEach(() => {
  testCache = createTempCacheDir();
});

afterEach(() => {
  testCache.cleanup();
});

describe("biblehub analyze — NT Greek interlinear (John 1:1)", () => {
  it("parses all 17 ordered Interlinear Tokens from /interlinear/john/1-1.htm", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1_1Html },
    });

    const result = await analyzePassage("John 1:1", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/interlinear/john/1-1.htm",
    ]);
    assert.equal(result.passage, "John 1:1");
    assert.equal(result.total_verses, 1);
    assert.equal(result.verses_returned, 1);
    assert.equal(result.truncated, undefined);
    assert.equal(result.help, undefined);
    assert.equal(result.verses.length, 1);

    const verse = result.verses[0]!;
    assert.equal(verse.reference, "John 1:1");
    assert.equal(verse.verse, 1);
    assert.equal(verse.language, "greek");
    assert.equal(verse.tokens.length, 17);

    assert.deepEqual(verse.tokens[0], {
      strongs: "G1722",
      surface: "Ἐν",
      transliteration: "En",
      gloss: "In [the]",
      morphology: "Prep",
      morphology_description: "Preposition",
    });
    assert.deepEqual(verse.tokens[1], {
      strongs: "G746",
      surface: "ἀρχῇ",
      transliteration: "archē",
      gloss: "beginning",
      morphology: "N-DFS",
      morphology_description: "Noun - Dative Feminine Singular",
    });
    assert.deepEqual(verse.tokens[4], {
      strongs: "G3056",
      surface: "Λόγος",
      transliteration: "Logos",
      gloss: "Word",
      morphology: "N-NMS",
      morphology_description: "Noun - Nominative Masculine Singular",
    });
    assert.deepEqual(verse.tokens[10], {
      strongs: "G3588",
      surface: "τὸν",
      transliteration: "ton",
      gloss: "-",
      morphology: "Art-AMS",
      morphology_description: "Article - Accusative Masculine Singular",
    });
    assert.deepEqual(verse.tokens[13], {
      strongs: "G2316",
      surface: "Θεὸς",
      transliteration: "Theos",
      gloss: "God",
      morphology: "N-NMS",
      morphology_description: "Noun - Nominative Masculine Singular",
    });
    assert.deepEqual(verse.tokens[16], {
      strongs: "G3056",
      surface: "Λόγος",
      transliteration: "Logos",
      gloss: "Word",
      morphology: "N-NMS",
      morphology_description: "Noun - Nominative Masculine Singular",
    });
  });

  it('outputs TOON by default and valid JSON with --json via `biblehub analyze "John 1:1"`', async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1_1Html },
    });

    const ioToon = createRecorder();
    const codeToon = await runCli(["analyze", "John 1:1"], {
      fetch: recorded.fetch,
      stdout: ioToon.stdout,
      stderr: ioToon.stderr,
      env: testCache.env,
    });

    assert.equal(codeToon, 0);
    assert.equal(ioToon.getStderr(), "");
    const decodedToon = decode(ioToon.getStdout()) as Record<string, unknown>;
    assert.equal(decodedToon.passage, "John 1:1");
    assert.equal(decodedToon.total_verses, 1);

    const ioJson = createRecorder();
    const codeJson = await runCli(["analyze", "John 1:1", "--json"], {
      fetch: recorded.fetch,
      stdout: ioJson.stdout,
      stderr: ioJson.stderr,
      env: testCache.env,
    });

    assert.equal(codeJson, 0);
    assert.equal(ioJson.getStderr(), "");
    const parsedJson = JSON.parse(ioJson.getStdout()) as Record<string, unknown>;
    assert.deepEqual(parsedJson, decodedToon);
  });
});

describe("biblehub analyze — OT Hebrew (Genesis 1:1), OT Aramaic (Daniel 2:4), and homograph Strong's suffixes", () => {
  it("parses all 7 OT Hebrew tokens from /interlinear/genesis/1-1.htm in logical reading order", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/genesis/1-1.htm": { body: genesis1_1Html },
    });

    const result = await analyzePassage("Genesis 1:1", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/interlinear/genesis/1-1.htm",
    ]);
    assert.equal(result.passage, "Genesis 1:1");
    assert.equal(result.verses.length, 1);

    const verse = result.verses[0]!;
    assert.equal(verse.reference, "Genesis 1:1");
    assert.equal(verse.verse, 1);
    assert.equal(verse.language, "hebrew");
    assert.equal(verse.tokens.length, 7);

    assert.deepEqual(verse.tokens, [
      {
        strongs: "H7225",
        surface: "בְּרֵאשִׁ֖ית",
        transliteration: "bə·rê·šîṯ",
        gloss: "In the beginning",
        morphology: "Prep-b ¦ N-fs",
        morphology_description: "Preposition-b ¦ Noun - feminine singular",
      },
      {
        strongs: "H1254",
        surface: "בָּרָ֣א",
        transliteration: "bā·rā",
        gloss: "created",
        morphology: "V-Qal-Perf-3ms",
        morphology_description:
          "Verb - Qal - Perfect - third person masculine singular",
      },
      {
        strongs: "H430",
        surface: "אֱלֹהִ֑ים",
        transliteration: "’ĕ·lō·hîm;",
        gloss: "God",
        morphology: "N-mp",
        morphology_description: "Noun - masculine plural",
      },
      {
        strongs: "H853",
        surface: "אֵ֥ת",
        transliteration: "’êṯ",
        gloss: "-",
        morphology: "DirObjM",
        morphology_description: "Direct object marker",
      },
      {
        strongs: "H8064",
        surface: "הַשָּׁמַ֖יִם",
        transliteration: "haš·šā·ma·yim",
        gloss: "the heavens",
        morphology: "Art ¦ N-mp",
        morphology_description: "Article ¦ Noun - masculine plural",
      },
      {
        strongs: "H853",
        surface: "וְאֵ֥ת",
        transliteration: "wə·’êṯ",
        gloss: "and",
        morphology: "Conj-w ¦ DirObjM",
        morphology_description: "Conjunctive waw ¦ Direct object marker",
      },
      {
        strongs: "H776",
        surface: "הָאָֽרֶץ׃",
        transliteration: "hā·’ā·reṣ.",
        gloss: "the earth",
        morphology: "Art ¦ N-fs",
        morphology_description: "Article ¦ Noun - feminine singular",
      },
    ]);
  });

  it("parses all 12 OT Hebrew-to-Biblical-Aramaic tokens from /interlinear/daniel/2-4.htm in logical reading order", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/daniel/2-4.htm": { body: daniel2_4Html },
    });

    const io = createRecorder();
    const code = await runCli(["analyze", "Daniel 2:4", "--json"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    const parsed = JSON.parse(io.getStdout()) as {
      passage: string;
      verses: Array<{
        reference: string;
        language: string;
        tokens: Array<Record<string, string>>;
      }>;
    };

    assert.equal(parsed.passage, "Daniel 2:4");
    const verse = parsed.verses[0]!;
    assert.equal(verse.reference, "Daniel 2:4");
    assert.equal(verse.language, "hebrew");
    assert.equal(verse.tokens.length, 12);

    assert.deepEqual(verse.tokens[0], {
      strongs: "H1696",
      surface: "וַֽיְדַבְּר֧וּ",
      transliteration: "way·ḏab·bə·rū",
      gloss: "And spoke",
      morphology: "Conj-w ¦ V-Piel-ConsecImperf-3mp",
      morphology_description:
        "Conjunctive waw ¦ Verb - Piel - Consecutive imperfect - third person masculine plural",
    });
    assert.deepEqual(verse.tokens[4], {
      strongs: "H4430",
      surface: "מַלְכָּא֙",
      transliteration: "mal·kā",
      gloss: "O king",
      morphology: "N-msd",
      morphology_description: "Noun - masculine singular determinate",
    });
    assert.deepEqual(verse.tokens[9], {
      strongs: "H5649",
      surface: "לְעַבְדַּיִךְ",
      transliteration: "lə·‘aḇ·ḏāḵ",
      gloss: "to your servants",
      morphology: "Prep-l ¦ N-mpc ¦ 2ms",
      morphology_description:
        "Preposition-l ¦ Noun - masculine plural construct ¦ second person masculine singular",
    });
    assert.deepEqual(verse.tokens[11], {
      strongs: "H2324",
      surface: "נְחַוֵּֽא׃",
      transliteration: "nə·ḥaw·wê.",
      gloss: "we will show",
      morphology: "V-Piel-Imperf-1cp",
      morphology_description:
        "Verb - Piel - Imperfect - first person common plural",
    });
  });

  it("canonicalizes lowercase homograph Strong's Number suffixes such as H2331b", async () => {
    const homographHtml = daniel2_4Html.replace(
      'href="/hebrew/2324.htm"',
      'href="/hebrew/2331B.htm"',
    );
    const recorded = createFixtureFetch({
      "/interlinear/daniel/2-4.htm": { body: homographHtml },
    });

    const result = await analyzePassage("Daniel 2:4", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(result.verses[0]?.tokens[11]?.strongs, "H2331b");
  });
});

describe("biblehub analyze — single-chapter shorthand (Jude 1) and contiguous ranges (John 1:1-3)", () => {
  it('analyzes single-chapter-book shorthand `biblehub analyze "Jude 1"` as Jude 1:1 against real fixture', async () => {
    const recorded = createFixtureFetch({
      "/interlinear/jude/1-1.htm": { body: jude1_1Html },
    });

    const io = createRecorder();
    const code = await runCli(["analyze", "Jude 1", "--json"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/interlinear/jude/1-1.htm",
    ]);

    const parsed = JSON.parse(io.getStdout()) as {
      passage: string;
      total_verses: number;
      verses_returned: number;
      verses: Array<{
        reference: string;
        verse: number;
        language: string;
        tokens: Array<Record<string, string>>;
      }>;
    };

    assert.equal(parsed.passage, "Jude 1:1");
    assert.equal(parsed.total_verses, 1);
    assert.equal(parsed.verses_returned, 1);
    assert.equal(parsed.verses[0]?.reference, "Jude 1:1");
    assert.equal(parsed.verses[0]?.tokens.length, 17);
    assert.deepEqual(parsed.verses[0]?.tokens[0], {
      strongs: "G2455",
      surface: "Ἰούδας",
      transliteration: "Ioudas",
      gloss: "Jude",
      morphology: "N-NMS",
      morphology_description: "Noun - Nominative Masculine Singular",
    });
    assert.deepEqual(parsed.verses[0]?.tokens[16], {
      strongs: "G2822",
      surface: "κλητοῖς",
      transliteration: "klētois",
      gloss: "called",
      morphology: "Adj-DMP",
      morphology_description: "Adjective - Dative Masculine Plural",
    });
  });

  it("analyzes contiguous single-chapter verse range John 1:1-3 in verse order", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1_1Html },
      "/interlinear/john/1-2.htm": { body: john1_2Html },
      "/interlinear/john/1-3.htm": { body: john1_3Html },
    });

    const result = await analyzePassage("John 1:1-3", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual([...recorded.requests].sort(), [
      "https://biblehub.com/interlinear/john/1-1.htm",
      "https://biblehub.com/interlinear/john/1-2.htm",
      "https://biblehub.com/interlinear/john/1-3.htm",
    ]);
    assert.equal(result.passage, "John 1:1-3");
    assert.equal(result.total_verses, 3);
    assert.equal(result.verses_returned, 3);
    assert.equal(result.truncated, undefined);
    assert.equal(result.help, undefined);
    assert.deepEqual(
      result.verses.map((v) => ({
        reference: v.reference,
        verse: v.verse,
        tokenCount: v.tokens.length,
        firstStrongs: v.tokens[0]?.strongs,
      })),
      [
        { reference: "John 1:1", verse: 1, tokenCount: 17, firstStrongs: "G1722" },
        { reference: "John 1:2", verse: 2, tokenCount: 7, firstStrongs: "G3778" },
        { reference: "John 1:3", verse: 3, tokenCount: 12, firstStrongs: "G3956" },
      ],
    );
  });
});

describe("biblehub analyze — 10-verse default cap, full chapters, and --full override", () => {
  function buildInterlinearRoutes(
    bookSlug: string,
    chapter: number,
    verseCount: number,
    sampleHtmls: readonly string[],
  ): Record<string, { body: string }> {
    const routes: Record<string, { body: string }> = {};
    for (let v = 1; v <= verseCount; v++) {
      routes[`/interlinear/${bookSlug}/${chapter}-${v}.htm`] = {
        body: sampleHtmls[(v - 1) % sampleHtmls.length]!,
      };
    }
    return routes;
  }

  it("caps explicit ranges exceeding 10 verses (John 1:1-15) at 10 verses by default with total count and --full hint", async () => {
    const recorded = createFixtureFetch(
      buildInterlinearRoutes("john", 1, 15, [
        john1_1Html,
        john1_2Html,
        john1_3Html,
      ]),
    );

    const io = createRecorder();
    const code = await runCli(["analyze", "John 1:1-15"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    assert.equal(recorded.requests.length, 10);
    assert.deepEqual(
      new Set(recorded.requests),
      new Set(
        Array.from(
          { length: 10 },
          (_, i) => `https://biblehub.com/interlinear/john/1-${i + 1}.htm`,
        ),
      ),
    );

    const decoded = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(decoded.passage, "John 1:1-15");
    assert.equal(decoded.total_verses, 15);
    assert.equal(decoded.verses_returned, 10);
    assert.equal(decoded.truncated, true);
    assert.equal((decoded.verses as unknown[]).length, 10);
    assert.equal(typeof decoded.help, "string");
    assert.ok(String(decoded.help).includes("--full"));
    assert.ok(String(decoded.help).includes("15"));
  });

  it("removes the 10-verse cap when --full is passed (John 1:1-15 --full)", async () => {
    const recorded = createFixtureFetch(
      buildInterlinearRoutes("john", 1, 15, [
        john1_1Html,
        john1_2Html,
        john1_3Html,
      ]),
    );

    const io = createRecorder();
    const code = await runCli(["analyze", "John 1:1-15", "--full", "--json"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    assert.equal(recorded.requests.length, 15);

    const parsed = JSON.parse(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.passage, "John 1:1-15");
    assert.equal(parsed.total_verses, 15);
    assert.equal(parsed.verses_returned, 15);
    assert.equal(parsed.truncated, undefined);
    assert.equal(parsed.help, undefined);
    assert.equal((parsed.verses as unknown[]).length, 15);
  });

  it('caps full chapter >10 verses (`biblehub analyze "John 1"`) at 10 verses with total_verses=51 and --full hint without extra HTTP requests', async () => {
    const recorded = createFixtureFetch(
      buildInterlinearRoutes("john", 1, 10, [
        john1_1Html,
        john1_2Html,
        john1_3Html,
      ]),
    );

    const io = createRecorder();
    const code = await runCli(["analyze", "John 1", "--json"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    assert.equal(recorded.requests.length, 10);

    const parsed = JSON.parse(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.passage, "John 1");
    assert.equal(parsed.total_verses, 51);
    assert.equal(parsed.verses_returned, 10);
    assert.equal(parsed.truncated, true);
    assert.equal((parsed.verses as unknown[]).length, 10);
    assert.ok(String(parsed.help).includes('biblehub analyze "John 1" --full'));
    assert.ok(String(parsed.help).includes("51"));
  });

  it("returns all verses without truncation for a full chapter with <=10 verses (Psalms 23)", async () => {
    const recorded = createFixtureFetch(
      buildInterlinearRoutes("psalms", 23, 6, [genesis1_1Html]),
    );

    const result = await analyzePassage("Psalms 23", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(recorded.requests.length, 6);
    assert.equal(result.passage, "Psalms 23");
    assert.equal(result.total_verses, 6);
    assert.equal(result.verses_returned, 6);
    assert.equal(result.truncated, undefined);
    assert.equal(result.help, undefined);
    assert.deepEqual(
      result.verses.map((v) => v.verse),
      [1, 2, 3, 4, 5, 6],
    );
  });

  it('caps bare single-chapter book (`biblehub analyze "Jude"`) at 10 of 25 verses with actionable --full hint', async () => {
    const recorded = createFixtureFetch(
      buildInterlinearRoutes("jude", 1, 10, [jude1_1Html]),
    );

    const result = await analyzePassage("Jude", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(recorded.requests.length, 10);
    assert.equal(result.passage, "Jude 1");
    assert.equal(result.total_verses, 25);
    assert.equal(result.verses_returned, 10);
    assert.equal(result.truncated, true);
    assert.ok(String(result.help).includes("full: true"));
    assert.ok(!String(result.help).includes("biblehub "));

    const io = createRecorder();
    const code = await runCli(["analyze", "Jude", "--json"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });
    assert.equal(code, 0);
    const cliOut = JSON.parse(io.getStdout()) as Record<string, unknown>;
    assert.ok(String(cliOut.help).includes('biblehub analyze "Jude" --full'));
  });
});

describe("biblehub analyze — caching, --refresh, concurrency, and errors", () => {
  it("permanently caches fetched interlinear HTML and serves repeat calls with zero fetch calls, while --refresh updates the cache", async () => {
    let currentHtml = john1_1Html;
    const requests: string[] = [];
    const dynamicFetch: FetchLike = async (input) => {
      const urlStr = typeof input === "string" ? input : input.toString();
      requests.push(urlStr);
      return new Response(currentHtml, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    };

    const first = await analyzePassage("John 1:1", {
      fetch: dynamicFetch,
      env: testCache.env,
    });
    assert.equal(requests.length, 1);
    assert.equal(first.verses[0]?.tokens[4]?.gloss, "Word");

    // Mutate upstream; cached read must not hit fetch
    currentHtml = john1_1Html.replace(
      '<span class="eng">Word</span>',
      '<span class="eng">Message</span>',
    );
    const second = await analyzePassage("John 1:1", {
      fetch: dynamicFetch,
      env: testCache.env,
    });
    assert.equal(requests.length, 1);
    assert.equal(second.verses[0]?.tokens[4]?.gloss, "Word");

    // --refresh bypasses cache and overwrites cached HTML
    const io = createRecorder();
    const code = await runCli(["analyze", "John 1:1", "--refresh", "--json"], {
      fetch: dynamicFetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });
    assert.equal(code, 0);
    assert.equal(requests.length, 2);
    const refreshed = JSON.parse(io.getStdout()) as {
      verses: Array<{ tokens: Array<{ gloss: string }> }>;
    };
    assert.equal(refreshed.verses[0]?.tokens[4]?.gloss, "Message");

    // Subsequent read without --refresh sees updated cache with zero fetch calls
    const third = await analyzePassage("John 1:1", {
      fetch: dynamicFetch,
      env: testCache.env,
    });
    assert.equal(requests.length, 2);
    assert.equal(third.verses[0]?.tokens[4]?.gloss, "Message");
  });

  it("enforces max-2 concurrency when fetching multi-verse interlinear ranges", async () => {
    let inFlight = 0;
    let peakInFlight = 0;
    const routes: Record<string, string> = {
      "/interlinear/john/1-1.htm": john1_1Html,
      "/interlinear/john/1-2.htm": john1_2Html,
      "/interlinear/john/1-3.htm": john1_3Html,
    };

    const delayedFetch: FetchLike = async (input) => {
      const pathname = new URL(
        typeof input === "string" ? input : input.toString(),
      ).pathname;
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 15));
      inFlight -= 1;
      return new Response(routes[pathname] ?? john1_1Html, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    };

    const result = await analyzePassage("John 1:1-3", {
      fetch: delayedFetch,
      env: testCache.env,
    });

    assert.equal(result.verses.length, 3);
    assert.ok(
      peakInFlight <= 2,
      `Expected peak concurrency <= 2, saw ${peakInFlight}`,
    );
  });

  it("fails loudly with PARSE_ERROR (exit 1) if an HTTP 200 interlinear page yields zero tokens", async () => {
    for (const badHtml of [
      "<html><body><div>No leftbox container</div></body></html>",
      '<html><body><div id="leftbox"><div class="padleft"><p>Empty page</p></div></div></body></html>',
      '<html><body><div id="leftbox"><div class="padleft"><table class="tablefloat"><tr><td></td></tr></table></div></div></body></html>',
    ]) {
      const localCache = createTempCacheDir();
      try {
        const recorded = createFixtureFetch({
          "/interlinear/john/1-1.htm": { body: badHtml },
        });
        const io = createRecorder();

        const code = await runCli(["analyze", "John 1:1"], {
          fetch: recorded.fetch,
          stdout: io.stdout,
          stderr: io.stderr,
          env: localCache.env,
        });

        assert.equal(code, 1);
        assert.equal(io.getStderr(), "");
        const parsed = decode(io.getStdout()) as Record<string, unknown>;
        assert.equal(parsed.code, "PARSE_ERROR");
      } finally {
        localCache.cleanup();
      }
    }
  });

  it("emits PASSAGE_NOT_FOUND (exit 1) on HTTP 404 interlinear verse", async () => {
    const recorded = createFixtureFetch({});
    const io = createRecorder();

    const code = await runCli(["analyze", "John 1:99"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 1);
    assert.equal(io.getStderr(), "");
    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.code, "PASSAGE_NOT_FOUND");
  });

  it("validates CLI arguments, rejects unknown flags (exit 2) before HTTP calls, and serves concise --help (exit 0)", async () => {
    const recorded = createFixtureFetch({});

    // Unknown flag
    const ioUnknown = createRecorder();
    const codeUnknown = await runCli(["analyze", "John 1:1", "--bogus"], {
      fetch: recorded.fetch,
      stdout: ioUnknown.stdout,
      stderr: ioUnknown.stderr,
    });
    assert.equal(codeUnknown, 2);
    assert.equal(ioUnknown.getStderr(), "");
    const unknownOut = decode(ioUnknown.getStdout()) as Record<string, unknown>;
    assert.ok(String(unknownOut.error).includes("--bogus"));
    assert.ok(String(unknownOut.help).includes("--full"));
    assert.ok(String(unknownOut.help).includes("--refresh"));
    assert.ok(String(unknownOut.help).includes("--json"));

    // Missing passage
    const ioMissing = createRecorder();
    const codeMissing = await runCli(["analyze"], {
      fetch: recorded.fetch,
      stdout: ioMissing.stdout,
      stderr: ioMissing.stderr,
    });
    assert.equal(codeMissing, 2);
    assert.equal(ioMissing.getStderr(), "");

    // Cross-chapter unsupported
    const ioCross = createRecorder();
    const codeCross = await runCli(["analyze", "John 1:50-2:5"], {
      fetch: recorded.fetch,
      stdout: ioCross.stdout,
      stderr: ioCross.stderr,
    });
    assert.equal(codeCross, 2);
    const crossOut = decode(ioCross.getStdout()) as Record<string, unknown>;
    assert.equal(crossOut.code, "CROSS_CHAPTER_UNSUPPORTED");

    // Per-command --help
    const ioHelp = createRecorder();
    const codeHelp = await runCli(["analyze", "--help"], {
      fetch: recorded.fetch,
      stdout: ioHelp.stdout,
      stderr: ioHelp.stderr,
    });
    assert.equal(codeHelp, 0);
    assert.equal(ioHelp.getStderr(), "");
    const helpOut = decode(ioHelp.getStdout()) as Record<string, unknown>;
    assert.equal(helpOut.command, "biblehub analyze");
    assert.ok(Array.isArray(helpOut.flags));
    assert.ok(Array.isArray(helpOut.examples));

    assert.equal(recorded.requests.length, 0);
  });

  it("matches ASCII transliterations through public analyzePassage word filtering on Hebrew and Greek fixtures", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/genesis/1-1.htm": { body: genesis1_1Html },
      "/interlinear/john/1-1.htm": { body: john1_1Html },
    });

    const bereshit = await analyzePassage("Genesis 1:1", {
      word: "bereshit",
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(bereshit.verses[0]?.tokens[0]?.strongs, "H7225");

    const haaretz = await analyzePassage("Genesis 1:1", {
      word: "haaretz",
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(haaretz.verses[0]?.tokens[0]?.strongs, "H776");

    const arche = await analyzePassage("John 1:1", {
      word: "arche",
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(arche.verses[0]?.tokens[0]?.strongs, "G746");

    const logos = await analyzePassage("John 1:1", {
      word: "logos",
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(logos.matched_tokens, 3);
    assert.ok(logos.verses[0]?.tokens.every((t) => t.strongs === "G3056"));
  });
});
