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

const interlinearJohn1_1Html = loadFixtureHtml("interlinear/john/1-1.htm");
const interlinearGenesis1_1Html = loadFixtureHtml("interlinear/genesis/1-1.htm");
const textJohn1_1Html = loadFixtureHtml("text/john/1-1.htm");
const textGenesis1_1Html = loadFixtureHtml("text/genesis/1-1.htm");
const textsJohn1_1Html = loadFixtureHtml("texts/john/1-1.htm");
const textsGenesis1_1Html = loadFixtureHtml("texts/genesis/1-1.htm");
const lexiconJohn1_1Html = loadFixtureHtml("lexicon/john/1-1.htm");
const lexiconGenesis1_1Html = loadFixtureHtml("lexicon/genesis/1-1.htm");

let testCache: ReturnType<typeof createTempCacheDir>;

beforeEach(() => {
  testCache = createTempCacheDir();
});

afterEach(() => {
  testCache.cleanup();
});

describe("biblehub analyze --include — validation and CLI help", () => {
  it("fails loudly with INVALID_INCLUDE (exit 2) before any HTTP call on invalid --include values and lists valid options", async () => {
    const recorded = createFixtureFetch({});

    for (const badValue of ["invalid", "text,bogus", ",", "text,"]) {
      const io = createRecorder();
      const code = await runCli(
        ["analyze", "John 1:1", "--include", badValue],
        {
          fetch: recorded.fetch,
          stdout: io.stdout,
          stderr: io.stderr,
          env: testCache.env,
        },
      );

      assert.equal(code, 2, `Expected exit code 2 for --include ${badValue}`);
      assert.equal(io.getStderr(), "");
      const out = decode(io.getStdout()) as Record<string, unknown>;
      assert.equal(out.code, "INVALID_INCLUDE");
      assert.ok(
        String(out.help).includes("text") &&
          String(out.help).includes("lexicon"),
        `Expected help to list valid options (text, lexicon), got: ${String(out.help)}`,
      );
    }

    await assert.rejects(
      () =>
        analyzePassage("John 1:1", {
          include: "commentary",
          fetch: recorded.fetch,
          env: testCache.env,
        }),
      (err: unknown) => {
        const e = err as { code?: string; exitCode?: number; help?: string };
        return (
          e.code === "INVALID_INCLUDE" &&
          e.exitCode === 2 &&
          Boolean(e.help?.includes("text")) &&
          Boolean(e.help?.includes("lexicon"))
        );
      },
    );

    assert.equal(recorded.requests.length, 0);
  });

  it("documents --include in `biblehub analyze --help` and unknown-flag hints", async () => {
    const recorded = createFixtureFetch({});

    const ioHelp = createRecorder();
    const codeHelp = await runCli(["analyze", "--help", "--json"], {
      fetch: recorded.fetch,
      stdout: ioHelp.stdout,
      stderr: ioHelp.stderr,
    });
    assert.equal(codeHelp, 0);
    const help = JSON.parse(ioHelp.getStdout()) as {
      usage: string;
      flags: Array<{ flag: string }>;
    };
    assert.ok(help.usage.includes("--include"));
    assert.ok(help.flags.some((f) => f.flag.startsWith("--include")));

    const ioUnknown = createRecorder();
    const codeUnknown = await runCli(["analyze", "John 1:1", "--bogus"], {
      fetch: recorded.fetch,
      stdout: ioUnknown.stdout,
      stderr: ioUnknown.stderr,
    });
    assert.equal(codeUnknown, 2);
    const unknownOut = decode(ioUnknown.getStdout()) as Record<string, unknown>;
    assert.ok(String(unknownOut.help).includes("--include"));
    assert.equal(recorded.requests.length, 0);
  });
});

describe("biblehub analyze --include text — NT Greek (John 1:1)", () => {
  it("fetches and caches /text/john/1-1.htm and attaches critical Greek editions + Peshitta to Verse Analysis", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: interlinearJohn1_1Html },
      "/text/john/1-1.htm": { body: textJohn1_1Html },
    });

    const result = await analyzePassage("John 1:1", {
      include: "text",
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual([...recorded.requests].sort(), [
      "https://biblehub.com/interlinear/john/1-1.htm",
      "https://biblehub.com/text/john/1-1.htm",
    ]);

    const verse = result.verses[0]!;
    assert.equal(verse.tokens.length, 17);
    assert.equal("lexicon" in verse, false);
    assert.ok(Array.isArray(verse.text));
    assert.equal(verse.text.length, 10);

    assert.deepEqual(verse.text[0], {
      slug: "nestle",
      name: "Nestle 1904",
      text: "Ἐν ἀρχῇ ἦν ὁ Λόγος, καὶ ὁ Λόγος ἦν πρὸς τὸν Θεόν, καὶ Θεὸς ἦν ὁ Λόγος.",
    });
    assert.deepEqual(verse.text[1], {
      slug: "whdc",
      name: "Westcott and Hort 1881",
      text: "ΕΝ ΑΡΧΗ ἦν ὁ λόγος, καὶ ὁ λόγος ἦν πρὸς τὸν θεόν, καὶ θεὸς ἦν ὁ λόγος.",
    });
    assert.equal(verse.text[3]?.name, "RP Byzantine Majority Text 2005");
    assert.equal(verse.text[6]?.name, "Scrivener's Textus Receptus 1894");
    assert.equal(verse.text[7]?.name, "Stephanus Textus Receptus 1550");
    assert.deepEqual(verse.text[9], {
      slug: "pes",
      name: "Aramaic NT: Peshitta",
      text: "ܒܪܫܝܬ ܐܝܬܘܗܝ ܗܘܐ ܡܠܬܐ ܘܗܘ ܡܠܬܐ ܐܝܬܘܗܝ ܗܘܐ ܠܘܬ ܐܠܗܐ ܘܐܠܗܐ ܐܝܬܘܗܝ ܗܘܐ ܗܘ ܡܠܬܐ ܀",
    });

    // Second call hits permanent disk cache with zero upstream HTTP requests
    const cachedResult = await analyzePassage("John 1:1", {
      include: "text",
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(recorded.requests.length, 2);
    assert.deepEqual(cachedResult, result);
  });

  it("omits text and lexicon keys from VerseAnalysis when --include is not passed", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: interlinearJohn1_1Html },
    });

    const result = await analyzePassage("John 1:1", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(recorded.requests.length, 1);
    assert.equal("text" in result.verses[0]!, false);
    assert.equal("lexicon" in result.verses[0]!, false);
  });

  it("also parses NT parallel /texts/john/1-1.htm layout cleanly when served", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: interlinearJohn1_1Html },
      "/text/john/1-1.htm": { body: textsJohn1_1Html },
    });

    const result = await analyzePassage("John 1:1", {
      include: "text",
      fetch: recorded.fetch,
      env: testCache.env,
    });

    const editions = result.verses[0]?.text;
    assert.ok(Array.isArray(editions));
    assert.equal(editions.length, 9);
    assert.equal(editions[0]?.slug, "sbl");
    assert.equal(editions[0]?.name, "SBL Greek New Testament 2010");
  });
});

describe("biblehub analyze --include text — OT Hebrew (Genesis 1:1) and error handling", () => {
  it("fetches and caches /texts/genesis/1-1.htm for OT verses and attaches WLC, WLC Consonants Only, and Aleppo Codex", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/genesis/1-1.htm": { body: interlinearGenesis1_1Html },
      "/texts/genesis/1-1.htm": { body: textsGenesis1_1Html },
    });

    const io = createRecorder();
    const code = await runCli(
      ["analyze", "Genesis 1:1", "--include", "text", "--json"],
      {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      },
    );

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    assert.deepEqual([...recorded.requests].sort(), [
      "https://biblehub.com/interlinear/genesis/1-1.htm",
      "https://biblehub.com/texts/genesis/1-1.htm",
    ]);

    const parsed = JSON.parse(io.getStdout()) as {
      verses: Array<{
        reference: string;
        language: string;
        tokens: unknown[];
        text?: Array<{ slug: string; name: string; text: string }>;
        lexicon?: unknown;
      }>;
    };

    const verse = parsed.verses[0]!;
    assert.equal(verse.reference, "Genesis 1:1");
    assert.equal(verse.language, "hebrew");
    assert.equal(verse.tokens.length, 7);
    assert.equal("lexicon" in verse, false);
    assert.deepEqual(verse.text, [
      {
        slug: "wlc",
        name: "Westminster Leningrad Codex",
        text: "בְּרֵאשִׁ֖ית בָּרָ֣א אֱלֹהִ֑ים אֵ֥ת הַשָּׁמַ֖יִם וְאֵ֥ת הָאָֽרֶץ׃",
      },
      {
        slug: "wlco",
        name: "WLC: Consonants Only",
        text: "בראשית ברא אלהים את השמים ואת הארץ׃",
      },
      {
        slug: "ale",
        name: "Aleppo Codex",
        text: "א בראשית ברא אלהים את השמים ואת הארץ",
      },
    ]);
  });

  it("emits PASSAGE_NOT_FOUND (exit 1) on 404 and PARSE_ERROR (exit 1) on text pages lacking critical editions", async () => {
    const recorded404 = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: interlinearJohn1_1Html },
    });
    const io404 = createRecorder();
    const code404 = await runCli(["analyze", "John 1:1", "--include", "text"], {
      fetch: recorded404.fetch,
      stdout: io404.stdout,
      stderr: io404.stderr,
      env: testCache.env,
    });
    assert.equal(code404, 1);
    assert.equal(io404.getStderr(), "");
    const out404 = decode(io404.getStdout()) as Record<string, unknown>;
    assert.equal(out404.code, "PASSAGE_NOT_FOUND");

    // Empty/malformed 200 or OT /text/ page lacking critical Hebrew editions
    for (const badHtml of [
      "<html><body><div>No leftbox</div></body></html>",
      '<html><body><div id="leftbox"><div class="padleft"><div class="vheading2">Greek Texts</div></div></div></body></html>',
      textGenesis1_1Html,
    ]) {
      const localCache = createTempCacheDir();
      try {
        const recordedBad = createFixtureFetch({
          "/interlinear/john/1-1.htm": { body: interlinearJohn1_1Html },
          "/text/john/1-1.htm": { body: badHtml },
        });
        const ioBad = createRecorder();
        const codeBad = await runCli(
          ["analyze", "John 1:1", "--include", "text"],
          {
            fetch: recordedBad.fetch,
            stdout: ioBad.stdout,
            stderr: ioBad.stderr,
            env: localCache.env,
          },
        );
        assert.equal(codeBad, 1);
        assert.equal(ioBad.getStderr(), "");
        const outBad = decode(ioBad.getStdout()) as Record<string, unknown>;
        assert.equal(outBad.code, "PARSE_ERROR");
      } finally {
        localCache.cleanup();
      }
    }
  });
});

describe("biblehub analyze --include lexicon — NT Greek (John 1:1) and OT Hebrew (Genesis 1:1)", () => {
  it("fetches and caches /lexicon/john/1-1.htm and attaches NASB alignment table and KJV Lexicon entries", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: interlinearJohn1_1Html },
      "/lexicon/john/1-1.htm": { body: lexiconJohn1_1Html },
    });

    const result = await analyzePassage("John 1:1", {
      include: "lexicon",
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual([...recorded.requests].sort(), [
      "https://biblehub.com/interlinear/john/1-1.htm",
      "https://biblehub.com/lexicon/john/1-1.htm",
    ]);

    const verse = result.verses[0]!;
    assert.equal("text" in verse, false);
    assert.ok(verse.lexicon);

    // NASB phrase-to-original-word alignment table (handles malformed <span="greek3">)
    assert.equal(verse.lexicon.nasb.length, 6);
    assert.deepEqual(verse.lexicon.nasb[0], {
      phrase: "In the beginning",
      original: "ἀρχῇ",
      transliteration: "archē",
      strongs: "G746",
      gloss: "beginning, origin",
      origin: "from archó",
      origin_strongs: "G757",
    });
    assert.deepEqual(verse.lexicon.nasb[1], {
      phrase: "was the Word,",
      original: "λόγος",
      transliteration: "logos",
      strongs: "G3056",
      gloss: "a word (as embodying an idea), a statement, a speech",
      origin: "from legó",
      origin_strongs: "G3004",
    });
    assert.deepEqual(verse.lexicon.nasb[3], {
      phrase: "was with God,",
      original: "θεόν",
      transliteration: "theon",
      strongs: "G2316",
      gloss: "God, a god",
      origin: "of uncertain origin",
    });

    // KJV Lexicon entries (17 Greek entries)
    assert.equal(verse.lexicon.kjv.length, 17);
    assert.deepEqual(verse.lexicon.kjv[0], {
      original: "εν",
      morphology: "preposition",
      transliteration: "en",
      phonetic: "en",
      definition: "in, at, (up-)on, by, etc.",
    });
    assert.equal(verse.lexicon.kjv[4]?.original, "λογος");
    assert.equal(
      verse.lexicon.kjv[4]?.morphology,
      "noun - nominative singular masculine",
    );
    assert.equal(verse.lexicon.kjv[4]?.transliteration, "logos");
    assert.equal(verse.lexicon.kjv[4]?.phonetic, "log'-os");
    assert.ok(verse.lexicon.kjv[4]?.definition.startsWith("something said"));

    // Cached repeat call hits disk cache with zero HTTP calls
    const cached = await analyzePassage("John 1:1", {
      include: "lexicon",
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(recorded.requests.length, 2);
    assert.deepEqual(cached, result);
  });

  it("fetches and parses /lexicon/genesis/1-1.htm including homograph H1254a and multi-word OT KJV Lexicon chunks", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/genesis/1-1.htm": { body: interlinearGenesis1_1Html },
      "/lexicon/genesis/1-1.htm": { body: lexiconGenesis1_1Html },
    });

    const result = await analyzePassage("Genesis 1:1", {
      include: "lexicon",
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual([...recorded.requests].sort(), [
      "https://biblehub.com/interlinear/genesis/1-1.htm",
      "https://biblehub.com/lexicon/genesis/1-1.htm",
    ]);

    const verse = result.verses[0]!;
    assert.equal("text" in verse, false);
    assert.ok(verse.lexicon);

    assert.equal(verse.lexicon.nasb.length, 5);
    assert.deepEqual(verse.lexicon.nasb[0], {
      phrase: "In the beginning",
      original: "בְּרֵאשִׁ֖ית",
      transliteration: "be·re·shit",
      strongs: "H7225",
      gloss: "beginning, chief",
      origin: "from rosh",
      origin_strongs: "H7218",
    });
    assert.deepEqual(verse.lexicon.nasb[1], {
      phrase: "God",
      original: "אֱלֹהִ֑ים",
      transliteration: "e·lo·him;",
      strongs: "H430",
      gloss: "God, god",
      origin: "pl. of eloah",
      origin_strongs: "H433",
    });
    assert.deepEqual(verse.lexicon.nasb[2], {
      phrase: "created",
      original: "בָּרָ֣א",
      transliteration: "ba·ra",
      strongs: "H1254a",
      gloss: "to shape, create",
      origin: "a prim. root",
    });

    // KJV Lexicon (7 Hebrew entries, with "created" having both bara' and 'eth)
    assert.equal(verse.lexicon.kjv.length, 7);
    assert.deepEqual(verse.lexicon.kjv[0], {
      phrase: "In the beginning",
      transliteration: "re'shiyth",
      phonetic: "ray-sheeth'",
      definition:
        "the first, in place, time, order or rank (specifically, a firstfruit) -- beginning, chief(-est), first(-fruits, part, time), principal thing.",
    });
    assert.equal(verse.lexicon.kjv[2]?.phrase, "created");
    assert.equal(verse.lexicon.kjv[2]?.transliteration, "bara'");
    assert.equal(verse.lexicon.kjv[2]?.phonetic, "baw-raw'");
    assert.equal(verse.lexicon.kjv[3]?.phrase, "created");
    assert.equal(verse.lexicon.kjv[3]?.transliteration, "'eth");
    assert.equal(verse.lexicon.kjv[3]?.phonetic, "ayth");
    assert.equal(verse.lexicon.kjv[6]?.phrase, "the earth");
    assert.equal(verse.lexicon.kjv[6]?.transliteration, "'erets");
  });

  it("emits PASSAGE_NOT_FOUND on 404 and PARSE_ERROR on empty/malformed verse lexicon HTML", async () => {
    const recorded404 = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: interlinearJohn1_1Html },
    });
    const io404 = createRecorder();
    const code404 = await runCli(
      ["analyze", "John 1:1", "--include", "lexicon"],
      {
        fetch: recorded404.fetch,
        stdout: io404.stdout,
        stderr: io404.stderr,
        env: testCache.env,
      },
    );
    assert.equal(code404, 1);
    assert.equal(io404.getStderr(), "");
    assert.equal(
      (decode(io404.getStdout()) as Record<string, unknown>).code,
      "PASSAGE_NOT_FOUND",
    );

    const localCache = createTempCacheDir();
    try {
      const recordedBad = createFixtureFetch({
        "/interlinear/john/1-1.htm": { body: interlinearJohn1_1Html },
        "/lexicon/john/1-1.htm": {
          body: "<html><body><div id='leftbox'><p>empty</p></div></body></html>",
        },
      });
      const ioBad = createRecorder();
      const codeBad = await runCli(
        ["analyze", "John 1:1", "--include", "lexicon"],
        {
          fetch: recordedBad.fetch,
          stdout: ioBad.stdout,
          stderr: ioBad.stderr,
          env: localCache.env,
        },
      );
      assert.equal(codeBad, 1);
      assert.equal(ioBad.getStderr(), "");
      assert.equal(
        (decode(ioBad.getStdout()) as Record<string, unknown>).code,
        "PARSE_ERROR",
      );
    } finally {
      localCache.cleanup();
    }
  });
});

describe("biblehub analyze --include text,lexicon — combined usage, TOON/JSON parity, --refresh, and truncation hints", () => {
  it("attaches both text and lexicon for John 1:1 with case-insensitive deduplicated --include and matches TOON to JSON", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: interlinearJohn1_1Html },
      "/text/john/1-1.htm": { body: textJohn1_1Html },
      "/lexicon/john/1-1.htm": { body: lexiconJohn1_1Html },
    });

    const ioToon = createRecorder();
    const codeToon = await runCli(
      ["analyze", "John 1:1", "--include", "TEXT, lexicon, text"],
      {
        fetch: recorded.fetch,
        stdout: ioToon.stdout,
        stderr: ioToon.stderr,
        env: testCache.env,
      },
    );

    assert.equal(codeToon, 0);
    assert.equal(ioToon.getStderr(), "");
    assert.deepEqual([...recorded.requests].sort(), [
      "https://biblehub.com/interlinear/john/1-1.htm",
      "https://biblehub.com/lexicon/john/1-1.htm",
      "https://biblehub.com/text/john/1-1.htm",
    ]);

    const decodedToon = decode(ioToon.getStdout()) as Record<string, unknown>;

    const ioJson = createRecorder();
    const codeJson = await runCli(
      ["analyze", "John 1:1", "--include", "text,lexicon", "--json"],
      {
        fetch: recorded.fetch,
        stdout: ioJson.stdout,
        stderr: ioJson.stderr,
        env: testCache.env,
      },
    );

    assert.equal(codeJson, 0);
    assert.equal(ioJson.getStderr(), "");
    // Second call served entirely from cache
    assert.equal(recorded.requests.length, 3);

    const parsedJson = JSON.parse(ioJson.getStdout()) as {
      verses: Array<{
        tokens: unknown[];
        text: unknown[];
        lexicon: { nasb: unknown[]; kjv: unknown[] };
      }>;
    };
    assert.deepEqual(parsedJson, decodedToon);
    assert.equal(parsedJson.verses[0]?.tokens.length, 17);
    assert.equal(parsedJson.verses[0]?.text.length, 10);
    assert.equal(parsedJson.verses[0]?.lexicon.nasb.length, 6);
    assert.equal(parsedJson.verses[0]?.lexicon.kjv.length, 17);
  });

  it("merges repeated --include flags (`--include text --include lexicon`) instead of dropping earlier values", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: interlinearJohn1_1Html },
      "/text/john/1-1.htm": { body: textJohn1_1Html },
      "/lexicon/john/1-1.htm": { body: lexiconJohn1_1Html },
    });

    const io = createRecorder();
    const code = await runCli(
      ["analyze", "John 1:1", "--include", "text", "--include", "lexicon", "--json"],
      {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      },
    );

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    const out = JSON.parse(io.getStdout()) as {
      verses: Array<{ text?: unknown[]; lexicon?: { nasb: unknown[]; kjv: unknown[] } }>;
    };
    assert.ok(Array.isArray(out.verses[0]?.text) && out.verses[0].text.length > 0);
    assert.ok(Array.isArray(out.verses[0]?.lexicon?.nasb) && out.verses[0].lexicon.nasb.length > 0);
  });

  it("attaches both text (/texts/) and lexicon (/lexicon/) for OT Hebrew Genesis 1:1", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/genesis/1-1.htm": { body: interlinearGenesis1_1Html },
      "/texts/genesis/1-1.htm": { body: textsGenesis1_1Html },
      "/lexicon/genesis/1-1.htm": { body: lexiconGenesis1_1Html },
    });

    const io = createRecorder();
    const code = await runCli(
      ["analyze", "Genesis 1:1", "--include=lexicon,text", "--json"],
      {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      },
    );

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    assert.deepEqual([...recorded.requests].sort(), [
      "https://biblehub.com/interlinear/genesis/1-1.htm",
      "https://biblehub.com/lexicon/genesis/1-1.htm",
      "https://biblehub.com/texts/genesis/1-1.htm",
    ]);

    const parsed = JSON.parse(io.getStdout()) as {
      verses: Array<{
        tokens: unknown[];
        text: Array<{ slug: string }>;
        lexicon: { nasb: Array<{ strongs: string }>; kjv: unknown[] };
      }>;
    };
    assert.equal(parsed.verses[0]?.tokens.length, 7);
    assert.deepEqual(
      parsed.verses[0]?.text.map((e) => e.slug),
      ["wlc", "wlco", "ale"],
    );
    assert.equal(parsed.verses[0]?.lexicon.nasb[2]?.strongs, "H1254a");
    assert.equal(parsed.verses[0]?.lexicon.kjv.length, 7);
  });

  it("refreshes cached supplementary text and lexicon pages when --refresh is passed", async () => {
    let currentTextHtml = textsGenesis1_1Html;
    let currentLexiconHtml = lexiconGenesis1_1Html;
    const requests: string[] = [];

    const dynamicFetch: FetchLike = async (input) => {
      const urlStr = typeof input === "string" ? input : input.toString();
      requests.push(urlStr);
      const pathname = new URL(urlStr).pathname;
      const body =
        pathname === "/interlinear/genesis/1-1.htm"
          ? interlinearGenesis1_1Html
          : pathname === "/texts/genesis/1-1.htm"
            ? currentTextHtml
            : currentLexiconHtml;
      return new Response(body, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    };

    const first = await analyzePassage("Genesis 1:1", {
      include: "text,lexicon",
      fetch: dynamicFetch,
      env: testCache.env,
    });
    assert.equal(requests.length, 3);
    assert.equal(first.verses[0]?.text?.[2]?.name, "Aleppo Codex");
    assert.equal(first.verses[0]?.lexicon?.nasb[2]?.gloss, "to shape, create");

    currentTextHtml = textsGenesis1_1Html.replace(
      "Aleppo Codex",
      "Aleppo Codex Updated",
    );
    currentLexiconHtml = lexiconGenesis1_1Html.replace(
      "to shape, create",
      "to fashion, create",
    );

    const refreshed = await analyzePassage("Genesis 1:1", {
      include: "text,lexicon",
      refresh: true,
      fetch: dynamicFetch,
      env: testCache.env,
    });
    assert.equal(requests.length, 6);
    assert.equal(refreshed.verses[0]?.text?.[2]?.name, "Aleppo Codex Updated");
    assert.equal(
      refreshed.verses[0]?.lexicon?.nasb[2]?.gloss,
      "to fashion, create",
    );

    // Subsequent call without --refresh reads updated cache with 0 fetches
    const cachedAfterRefresh = await analyzePassage("Genesis 1:1", {
      include: "text,lexicon",
      fetch: dynamicFetch,
      env: testCache.env,
    });
    assert.equal(requests.length, 6);
    assert.equal(
      cachedAfterRefresh.verses[0]?.text?.[2]?.name,
      "Aleppo Codex Updated",
    );
  });

  it("carries --include forward in the --full help hint on truncated ranges and enforces max-2 concurrency", async () => {
    let inFlight = 0;
    let peakInFlight = 0;

    const delayedFetch: FetchLike = async (input) => {
      const pathname = new URL(
        typeof input === "string" ? input : input.toString(),
      ).pathname;
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;

      const body = pathname.startsWith("/text/")
        ? textJohn1_1Html
        : pathname.startsWith("/lexicon/")
          ? lexiconJohn1_1Html
          : interlinearJohn1_1Html;
      return new Response(body, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    };

    const result = await analyzePassage("John 1:1-12", {
      include: "text,lexicon",
      fetch: delayedFetch,
      env: testCache.env,
    });

    assert.equal(result.truncated, true);
    assert.equal(result.verses_returned, 10);
    assert.equal(result.total_verses, 12);
    assert.ok(
      peakInFlight <= 2,
      `Expected peak concurrency <= 2, got ${peakInFlight}`,
    );
    assert.ok(
      result.help?.includes("text,lexicon") && result.help?.includes("full: true"),
      `Expected transport-neutral truncation help hint to carry forward include, got: ${result.help}`,
    );
    assert.ok(!result.help?.includes("biblehub "));

    const io = createRecorder();
    const code = await runCli(
      ["analyze", "John 1:1-12", "--include", "text,lexicon", "--json"],
      {
        fetch: delayedFetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      },
    );
    assert.equal(code, 0);
    const cliOut = JSON.parse(io.getStdout()) as Record<string, unknown>;
    assert.ok(
      String(cliOut.help).includes(
        'biblehub analyze "John 1:1-12" --include text,lexicon --full',
      ),
      `Expected CLI truncation help hint to carry forward --include, got: ${String(cliOut.help)}`,
    );
  });
});
