import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import {
  BibleHubError,
  DEFAULT_LEXICON_TRUNCATION_CHARS,
  defineStrongs,
  parseStrongsNumber,
} from "../src/index.js";
import { createRecorder } from "./helpers/cli.js";
import {
  createFixtureFetch,
  createTempCacheDir,
  loadFixtureHtml,
} from "./helpers/fixtures.js";

const greek3056Html = loadFixtureHtml("greek/3056.htm");
const greek2316Html = loadFixtureHtml("greek/2316.htm");
const hebrew7225Html = loadFixtureHtml("hebrew/7225.htm");
const hebrew1254Html = loadFixtureHtml("hebrew/1254.htm");
const hebrew1254aHtml = loadFixtureHtml("hebrew/1254a.htm");

let testCache: ReturnType<typeof createTempCacheDir>;

beforeEach(() => {
  testCache = createTempCacheDir();
});

afterEach(() => {
  testCache.cleanup();
});

describe("Strong's Number parsing and CLI validation", () => {
  it("parses Greek, Hebrew/Aramaic, leading-zero, and homograph Strong's Numbers case-insensitively", () => {
    assert.deepEqual(parseStrongsNumber("G3056"), {
      language: "greek",
      number: 3056,
      canonical: "G3056",
      urlPath: "/greek/3056.htm",
    });

    assert.deepEqual(parseStrongsNumber("  g03056 "), {
      language: "greek",
      number: 3056,
      canonical: "G3056",
      urlPath: "/greek/3056.htm",
    });

    assert.deepEqual(parseStrongsNumber("h7225"), {
      language: "hebrew",
      number: 7225,
      canonical: "H7225",
      urlPath: "/hebrew/7225.htm",
    });

    assert.deepEqual(parseStrongsNumber("H1254A"), {
      language: "hebrew",
      number: 1254,
      suffix: "a",
      canonical: "H1254a",
      urlPath: "/hebrew/1254a.htm",
    });
  });

  it("rejects malformed Strong's Numbers with INVALID_STRONGS (exit 2) before any HTTP fetch", async () => {
    const invalidInputs = [
      "",
      "   ",
      "3056",
      "X3056",
      "G0",
      "H000",
      "Gabc",
      "G-3056",
      "H1254ab",
      "G 3056",
      "G3056!",
    ];

    for (const bad of invalidInputs) {
      assert.throws(
        () => parseStrongsNumber(bad),
        (err: unknown) =>
          err instanceof BibleHubError &&
          err.code === "INVALID_STRONGS" &&
          err.exitCode === 2,
        `Expected INVALID_STRONGS for "${bad}"`,
      );
    }

    const recorded = createFixtureFetch({});
    for (const bad of ["3056", "X99", "G0", "H1254ab"]) {
      const io = createRecorder();
      const code = await runCli(["define", bad], {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      });

      assert.equal(code, 2, `Expected exit 2 for "${bad}"`);
      assert.equal(io.getStderr(), "");
      const parsed = decode(io.getStdout()) as Record<string, unknown>;
      assert.equal(parsed.code, "INVALID_STRONGS");
      assert.equal(typeof parsed.help, "string");
    }

    assert.equal(recorded.requests.length, 0);
  });

  it("validates missing arguments, extra arguments, unknown flags, and --help on `biblehub define`", async () => {
    const recorded = createFixtureFetch({});

    // Missing <strongs>
    const ioMissing = createRecorder();
    const missingCode = await runCli(["define"], {
      fetch: recorded.fetch,
      stdout: ioMissing.stdout,
      stderr: ioMissing.stderr,
    });
    assert.equal(missingCode, 2);
    assert.equal(ioMissing.getStderr(), "");
    const missingOut = decode(ioMissing.getStdout()) as Record<string, unknown>;
    assert.ok(String(missingOut.error).includes("strongs"));
    assert.ok(String(missingOut.help).includes("biblehub define"));

    // Extra positional argument
    const ioExtra = createRecorder();
    const extraCode = await runCli(["define", "G3056", "extra"], {
      fetch: recorded.fetch,
      stdout: ioExtra.stdout,
      stderr: ioExtra.stderr,
    });
    assert.equal(extraCode, 2);
    assert.equal(ioExtra.getStderr(), "");

    // Unknown flag
    const ioFlag = createRecorder();
    const flagCode = await runCli(["define", "G3056", "--bogus"], {
      fetch: recorded.fetch,
      stdout: ioFlag.stdout,
      stderr: ioFlag.stderr,
    });
    assert.equal(flagCode, 2);
    assert.equal(ioFlag.getStderr(), "");
    const flagOut = decode(ioFlag.getStdout()) as Record<string, unknown>;
    assert.ok(String(flagOut.error).includes("--bogus"));
    assert.ok(String(flagOut.help).includes("--section"));
    assert.ok(String(flagOut.help).includes("--full"));
    assert.ok(String(flagOut.help).includes("--refresh"));
    assert.ok(String(flagOut.help).includes("--json"));

    // --help
    const ioHelp = createRecorder();
    const helpCode = await runCli(["define", "--help"], {
      fetch: recorded.fetch,
      stdout: ioHelp.stdout,
      stderr: ioHelp.stderr,
    });
    assert.equal(helpCode, 0);
    assert.equal(ioHelp.getStderr(), "");
    const helpOut = decode(ioHelp.getStdout()) as Record<string, unknown>;
    assert.equal(helpOut.command, "biblehub define");
    assert.ok(Array.isArray(helpOut.flags));
    const flagNames = (helpOut.flags as Array<{ flag: string }>).map((f) => f.flag);
    assert.ok(flagNames.some((f) => f.startsWith("--section")));
    assert.ok(flagNames.includes("--full"));
    assert.ok(Array.isArray(helpOut.examples));

    assert.equal(recorded.requests.length, 0);
  });
});

describe("biblehub define — Greek Lexicon Entry (G3056, G2316)", () => {
  it("fetches /greek/3056.htm and parses all sections of G3056 (logos) including Thayer's recovery past stray XML tags", async () => {
    const recorded = createFixtureFetch({
      "/greek/3056.htm": { body: greek3056Html },
    });

    const entry = await defineStrongs("g3056", {
      fetch: recorded.fetch,
      env: testCache.env,
      full: true,
    });

    assert.deepEqual(recorded.requests, ["https://biblehub.com/greek/3056.htm"]);
    assert.equal(entry.strongs, "G3056");
    assert.equal(entry.language, "greek");

    // Lexical Summary
    assert.deepEqual(entry.summary, {
      title: "logos: Word, speech, message, account, reason, doctrine",
      original_word: "λόγος",
      part_of_speech: "Noun, Masculine",
      transliteration: "logos",
      pronunciation: "LO-gos",
      phonetic_spelling: "(log'-os)",
      kjv: "account, cause, communication, X concerning, doctrine, fame, X have to do, intent, matter, mouth, preaching, question, reason, + reckon, remove, say(-ing), shew, X speaker, speech, talk, thing, + none of these things move me, tidings, treatise, utterance, word, work",
      nasb: "word, words, statement, message, speech, account, matter",
      word_origin: "[from G3004 (λέγω - said)]",
      definition: [
        "1. something said (including the thought)",
        "2. (by implication) a topic (subject of discourse), also reasoning (the mental faculty) or motive",
        "3. (by extension) a computation",
        "4. (specially, with the article in John) the Divine Expression (i.e. Christ)",
      ].join("\n"),
    });

    // Strong's Exhaustive Concordance
    assert.ok(entry.strongs_concordance?.startsWith("a word, the Word"));
    assert.ok(entry.strongs_concordance?.includes("From lego; something said"));
    assert.ok(entry.strongs_concordance?.includes("see GREEK lego"));

    // HELPS Word-studies
    assert.ok(entry.helps_word_studies?.includes("3056 lógos"));
    assert.ok(entry.helps_word_studies?.includes("preeminently used of Christ (Jn 1:1)"));
    assert.ok(!entry.helps_word_studies?.includes("discovery.htm"));

    // NAS Exhaustive Concordance
    assert.ok(entry.nas_concordance);
    assert.equal(entry.nas_concordance.word_origin, "from legó");
    assert.equal(
      entry.nas_concordance.definition,
      "a word (as embodying an idea), a statement, a speech",
    );
    assert.equal(entry.nas_concordance.translations.length, 38);
    assert.deepEqual(entry.nas_concordance.translations[0], {
      rendering: "account",
      count: 7,
    });
    assert.deepEqual(entry.nas_concordance.translations[1], {
      rendering: "account*",
      count: 1,
    });
    assert.deepEqual(entry.nas_concordance.translations[36], {
      rendering: "word",
      count: 179,
    });
    assert.deepEqual(entry.nas_concordance.translations[37], {
      rendering: "words",
      count: 61,
    });

    // Thayer's Greek Lexicon
    assert.ok(entry.lexicon);
    assert.equal(entry.lexicon.source, "Thayer's Greek Lexicon");
    assert.ok(entry.lexicon.text.startsWith("STRONGS NT 3056: λόγος"));
    assert.ok(entry.lexicon.text.includes("see Sophocles Lexicon, under the word, 10)."));
    assert.ok(!entry.lexicon.text.includes("topic:word"));
    assert.equal(entry.lexicon.total_chars, entry.lexicon.text.length);
    assert.equal(entry.lexicon.truncated, undefined);
    assert.ok(entry.lexicon.total_chars > 14_000);

    // Topical Lexicon (recovered after Thayer's broken tags)
    assert.ok(entry.topical_lexicon);
    assert.ok(entry.topical_lexicon.text.startsWith("Scope of Meaning and Range of Use"));
    assert.ok(entry.topical_lexicon.text.includes("faith becomes sight."));
    assert.equal(entry.topical_lexicon.total_chars, entry.topical_lexicon.text.length);
    assert.equal(entry.topical_lexicon.truncated, undefined);
    assert.ok(entry.topical_lexicon.total_chars > 5_000);
    assert.equal(entry.help, undefined);

    // Forms and Transliterations
    assert.ok(Array.isArray(entry.forms_and_transliterations));
    assert.ok(entry.forms_and_transliterations.includes("λόγος"));
    assert.ok(entry.forms_and_transliterations.includes("λόγον"));
    assert.ok(entry.forms_and_transliterations.includes("lógos"));
    assert.ok(entry.forms_and_transliterations.includes("lógous"));
  });

  it("parses G2316 (theos) and outputs identical TOON and --json structures via `biblehub define`", async () => {
    const recordedToon = createFixtureFetch({
      "/greek/2316.htm": { body: greek2316Html },
    });
    const ioToon = createRecorder();

    const codeToon = await runCli(["define", "G2316"], {
      fetch: recordedToon.fetch,
      stdout: ioToon.stdout,
      stderr: ioToon.stderr,
      env: testCache.env,
    });

    assert.equal(codeToon, 0);
    assert.equal(ioToon.getStderr(), "");
    const decodedToon = decode(ioToon.getStdout()) as Record<string, unknown>;
    assert.equal(decodedToon.strongs, "G2316");
    assert.equal(decodedToon.language, "greek");

    const summary = decodedToon.summary as Record<string, unknown>;
    assert.equal(summary.original_word, "θεός");
    assert.equal(summary.transliteration, "theos");

    const nas = decodedToon.nas_concordance as {
      translations: Array<{ rendering: string; count: number }>;
    };
    assert.ok(
      nas.translations.some((t) => t.rendering === "God" && t.count === 1267),
    );

    const recordedJson = createFixtureFetch({
      "/greek/2316.htm": { body: greek2316Html },
    });
    const ioJson = createRecorder();

    const codeJson = await runCli(["define", "g2316", "--json"], {
      fetch: recordedJson.fetch,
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

describe("biblehub define — Hebrew Lexicon Entries (H7225, H1254)", () => {
  it("fetches /hebrew/7225.htm and parses H7225 (reshith) including NAS counts, Brown-Driver-Briggs, Topical Lexicon, and Forms", async () => {
    const recorded = createFixtureFetch({
      "/hebrew/7225.htm": { body: hebrew7225Html },
    });

    const entry = await defineStrongs("h7225", {
      fetch: recorded.fetch,
      env: testCache.env,
      full: true,
    });

    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/hebrew/7225.htm",
    ]);
    assert.equal(entry.strongs, "H7225");
    assert.equal(entry.language, "hebrew");

    assert.deepEqual(entry.summary, {
      title: "reshith: Beginning, first, chief, choice part",
      original_word: "רֵאשִׁית",
      part_of_speech: "Noun Feminine",
      transliteration: "re'shiyth",
      pronunciation: "ray-SHEETH",
      phonetic_spelling: "(ray-sheeth')",
      kjv: "beginning, chief(-est), first(-fruits, part, time), principal thing",
      nasb: "beginning, first, first fruits, choicest, choice, finest, foremost",
      word_origin: "[from the same as H7218 (רוֹאשׁ - head)]",
      definition:
        "1. the first, in place, time, order or rank (specifically, a firstfruit)",
    });

    assert.ok(entry.strongs_concordance?.includes("From the same as ro'sh"));
    assert.ok(entry.strongs_concordance?.includes("see HEBREW ro'sh"));
    assert.equal(entry.helps_word_studies, undefined);

    assert.deepEqual(entry.nas_concordance, {
      word_origin: "from rosh",
      definition: "beginning, chief",
      translations: [
        { rendering: "beginning", count: 19 },
        { rendering: "choice", count: 2 },
        { rendering: "choicest", count: 3 },
        { rendering: "finest", count: 2 },
        { rendering: "first", count: 16 },
        { rendering: "first fruits", count: 7 },
        { rendering: "foremost", count: 2 },
      ],
    });

    assert.ok(entry.lexicon);
    assert.equal(entry.lexicon.source, "Brown-Driver-Briggs");
    assert.ok(entry.lexicon.text.includes("noun feminine beginning, chief"));
    assert.ok(entry.lexicon.text.includes("Proverbs 4:7 (of wisdom)."));
    assert.equal(entry.lexicon.total_chars, entry.lexicon.text.length);
    assert.ok(entry.lexicon.total_chars > 2_000);

    assert.ok(entry.topical_lexicon);
    assert.ok(entry.topical_lexicon.text.startsWith("Range of Meaning"));
    assert.ok(entry.topical_lexicon.text.includes("Philippians 1:6"));
    assert.equal(
      entry.topical_lexicon.total_chars,
      entry.topical_lexicon.text.length,
    );

    assert.ok(Array.isArray(entry.forms_and_transliterations));
    assert.ok(entry.forms_and_transliterations.includes("בראשית"));
    assert.ok(entry.forms_and_transliterations.includes("bereShit"));
  });

  it("parses H1254 (bara') cleanly even when NAS Exhaustive Concordance and summary NASB are omitted", async () => {
    const recorded = createFixtureFetch({
      "/hebrew/1254.htm": { body: hebrew1254Html },
    });
    const io = createRecorder();

    const code = await runCli(["define", "H1254", "--full", "--json"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/hebrew/1254.htm",
    ]);

    const parsed = JSON.parse(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.strongs, "H1254");
    assert.equal(parsed.language, "hebrew");
    assert.equal("nas_concordance" in parsed, false);
    assert.equal("helps_word_studies" in parsed, false);

    const summary = parsed.summary as Record<string, unknown>;
    assert.equal(summary.original_word, "בָּרָא");
    assert.equal(summary.part_of_speech, "Verb");
    assert.equal(summary.transliteration, "bara'");
    assert.equal(summary.word_origin, "[a primitive root]");
    assert.equal("nasb" in summary, false);
    assert.equal(
      summary.definition,
      [
        "1. (absolutely) to create",
        "2. (qualified) to cut down (a wood), select, feed (as formative processes)",
      ].join("\n"),
    );

    const lexicon = parsed.lexicon as {
      source: string;
      text: string;
      total_chars: number;
    };
    assert.equal(lexicon.source, "Brown-Driver-Briggs");
    assert.ok(lexicon.text.includes("shape, create"));
    assert.ok(lexicon.text.includes("II. [בָּרָא]"));
    assert.equal(lexicon.total_chars, lexicon.text.length);

    const topical = parsed.topical_lexicon as {
      text: string;
      total_chars: number;
    };
    assert.ok(topical.text.startsWith("Foundation in Genesis"));
    assert.equal(topical.total_chars, topical.text.length);

    assert.ok(Array.isArray(parsed.forms_and_transliterations));
    assert.ok(
      (parsed.forms_and_transliterations as string[]).includes("ברא"),
    );
  });
});

describe("biblehub define — caching, --refresh, and runtime errors", () => {
  it("caches fetched lexicon pages permanently on disk and serves repeat lookups with zero HTTP fetches", async () => {
    const recorded = createFixtureFetch({
      "/greek/3056.htm": { body: greek3056Html },
    });

    const io1 = createRecorder();
    const code1 = await runCli(["define", "G3056", "--json"], {
      fetch: recorded.fetch,
      stdout: io1.stdout,
      stderr: io1.stderr,
      env: testCache.env,
    });
    assert.equal(code1, 0);
    assert.equal(recorded.requests.length, 1);

    // Repeat lookup (different case) hits permanent cache without calling fetch
    const io2 = createRecorder();
    const code2 = await runCli(["define", "g3056", "--json"], {
      fetch: recorded.fetch,
      stdout: io2.stdout,
      stderr: io2.stderr,
      env: testCache.env,
    });
    assert.equal(code2, 0);
    assert.equal(io2.getStderr(), "");
    assert.equal(recorded.requests.length, 1);
    assert.deepEqual(JSON.parse(io2.getStdout()), JSON.parse(io1.getStdout()));
  });

  it("bypasses cache on --refresh, fetches fresh HTML, and overwrites the cached entry", async () => {
    let callCount = 0;
    const updatedHtml = greek3056Html.replace(
      "logos: Word, speech, message, account, reason, doctrine",
      "logos: Refreshed title",
    );

    const dynamicFetch = async () => {
      callCount += 1;
      const body = callCount === 1 ? greek3056Html : updatedHtml;
      return new Response(body, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    };

    const first = await defineStrongs("G3056", {
      fetch: dynamicFetch,
      env: testCache.env,
    });
    assert.equal(callCount, 1);
    assert.equal(
      first.summary?.title,
      "logos: Word, speech, message, account, reason, doctrine",
    );

    // --refresh via CLI fetches again and updates cache
    const ioRefresh = createRecorder();
    const refreshCode = await runCli(["define", "G3056", "--refresh", "--json"], {
      fetch: dynamicFetch,
      stdout: ioRefresh.stdout,
      stderr: ioRefresh.stderr,
      env: testCache.env,
    });
    assert.equal(refreshCode, 0);
    assert.equal(callCount, 2);
    const refreshed = JSON.parse(ioRefresh.getStdout()) as {
      summary: { title: string };
    };
    assert.equal(refreshed.summary.title, "logos: Refreshed title");

    // Subsequent cached read reflects the refreshed HTML with 0 new fetches
    const cachedAfter = await defineStrongs("G3056", {
      fetch: dynamicFetch,
      env: testCache.env,
    });
    assert.equal(callCount, 2);
    assert.equal(cachedAfter.summary?.title, "logos: Refreshed title");
  });

  it("fails cleanly with STRONGS_NOT_FOUND and exit code 1 on upstream HTTP 404 without caching", async () => {
    const recorded = createFixtureFetch({});
    const io = createRecorder();

    const code = await runCli(["define", "G99999"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 1);
    assert.equal(io.getStderr(), "");
    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/greek/99999.htm",
    ]);

    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.code, "STRONGS_NOT_FOUND");
    assert.ok(String(parsed.error).includes("G99999"));
    assert.equal(typeof parsed.help, "string");
    assert.ok(!io.getStdout().includes("at "));

    // Second call still hits upstream because 404 is not cached
    const io2 = createRecorder();
    const code2 = await runCli(["define", "G99999", "--json"], {
      fetch: recorded.fetch,
      stdout: io2.stdout,
      stderr: io2.stderr,
      env: testCache.env,
    });
    assert.equal(code2, 1);
    assert.equal(recorded.requests.length, 2);
    const parsedJson = JSON.parse(io2.getStdout()) as Record<string, unknown>;
    assert.equal(parsedJson.code, "STRONGS_NOT_FOUND");
  });

  it("emits PARSE_ERROR and exit code 1 on malformed or empty HTTP 200 lexicon HTML", async () => {
    const recorded = createFixtureFetch({
      "/greek/3056.htm": {
        body: '<html><body><div id="leftbox"><div class="padleft"><div class="vheading2">Links</div></div></div></body></html>',
      },
    });
    const io = createRecorder();

    const code = await runCli(["define", "G3056"], {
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
});

describe("biblehub define — default truncation and --full (Ticket #7)", () => {
  it("truncates Thayer's and Topical Lexicon to ~1,000 chars by default while keeping summary, Strong's, HELPS, and NAS full with contextual help hints", async () => {
    const recorded = createFixtureFetch({
      "/greek/3056.htm": { body: greek3056Html },
    });

    const entry = await defineStrongs("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(DEFAULT_LEXICON_TRUNCATION_CHARS, 1000);
    assert.equal(entry.strongs, "G3056");

    // Full core sections are never truncated
    assert.equal(entry.summary?.original_word, "λόγος");
    assert.ok(entry.strongs_concordance?.includes("see GREEK lego"));
    assert.ok(entry.helps_word_studies?.includes("preeminently used of Christ (Jn 1:1)"));
    assert.equal(entry.nas_concordance?.translations.length, 38);

    // Thayer's truncated cleanly
    assert.ok(entry.lexicon);
    assert.equal(entry.lexicon.source, "Thayer's Greek Lexicon");
    assert.equal(entry.lexicon.truncated, true);
    assert.ok(entry.lexicon.total_chars > 14_000);
    assert.ok(entry.lexicon.text.length <= DEFAULT_LEXICON_TRUNCATION_CHARS);
    assert.ok(entry.lexicon.text.length >= 700);
    assert.ok(entry.lexicon.text.endsWith("..."));
    assert.ok(entry.lexicon.text.startsWith("STRONGS NT 3056: λόγος"));

    // Topical Lexicon truncated cleanly
    assert.ok(entry.topical_lexicon);
    assert.equal(entry.topical_lexicon.truncated, true);
    assert.ok(entry.topical_lexicon.total_chars > 5_000);
    assert.ok(entry.topical_lexicon.text.length <= DEFAULT_LEXICON_TRUNCATION_CHARS);
    assert.ok(entry.topical_lexicon.text.length >= 700);
    assert.ok(entry.topical_lexicon.text.endsWith("..."));

    // Transport-neutral core help hints (CLI formats concrete `biblehub` commands)
    assert.ok(Array.isArray(entry.help));
    assert.ok(entry.help.every((hint) => !hint.includes("biblehub ")));
    assert.ok(
      entry.help.some((hint) => hint.includes('"lexicon"') && hint.includes("G3056")),
    );
    assert.ok(
      entry.help.some((hint) => hint.includes('"topical"') && hint.includes("G3056")),
    );
    assert.ok(
      entry.help.some((hint) => hint.includes("full: true") && hint.includes("G3056")),
    );
  });

  it("truncates Brown-Driver-Briggs and Topical Lexicon by default on Hebrew H7225 and returns untruncated entry with --full via CLI", async () => {
    const recorded = createFixtureFetch({
      "/hebrew/7225.htm": { body: hebrew7225Html },
    });

    // Default CLI call (TOON)
    const ioDefault = createRecorder();
    const defaultCode = await runCli(["define", "H7225"], {
      fetch: recorded.fetch,
      stdout: ioDefault.stdout,
      stderr: ioDefault.stderr,
      env: testCache.env,
    });
    assert.equal(defaultCode, 0);
    assert.equal(ioDefault.getStderr(), "");
    const defaultOut = decode(ioDefault.getStdout()) as Record<string, unknown>;
    const defaultLex = defaultOut.lexicon as {
      source: string;
      text: string;
      total_chars: number;
      truncated?: boolean;
    };
    const defaultTopical = defaultOut.topical_lexicon as {
      text: string;
      total_chars: number;
      truncated?: boolean;
    };
    assert.equal(defaultLex.source, "Brown-Driver-Briggs");
    assert.equal(defaultLex.truncated, true);
    assert.ok(defaultLex.total_chars > 2_000);
    assert.ok(defaultLex.text.length <= DEFAULT_LEXICON_TRUNCATION_CHARS);
    assert.ok(defaultLex.text.endsWith("..."));

    assert.equal(defaultTopical.truncated, true);
    assert.ok(defaultTopical.total_chars > 5_000);
    assert.ok(defaultTopical.text.length <= DEFAULT_LEXICON_TRUNCATION_CHARS);
    assert.ok(defaultTopical.text.endsWith("..."));

    const help = defaultOut.help as string[];
    assert.ok(Array.isArray(help));
    assert.ok(
      help.some((h) => h.includes("biblehub define H7225 --section lexicon") && h.includes("Brown-Driver-Briggs")),
    );
    assert.ok(help.some((h) => h.includes("biblehub define H7225 --full")));

    // --full CLI call (JSON) serves from cache with 0 extra HTTP calls and no truncation hints
    const ioFull = createRecorder();
    const fullCode = await runCli(["define", "H7225", "--full", "--json"], {
      fetch: recorded.fetch,
      stdout: ioFull.stdout,
      stderr: ioFull.stderr,
      env: testCache.env,
    });
    assert.equal(fullCode, 0);
    assert.equal(ioFull.getStderr(), "");
    assert.equal(recorded.requests.length, 1);

    const fullOut = JSON.parse(ioFull.getStdout()) as Record<string, unknown>;
    const fullLex = fullOut.lexicon as {
      text: string;
      total_chars: number;
      truncated?: boolean;
    };
    const fullTopical = fullOut.topical_lexicon as {
      text: string;
      total_chars: number;
      truncated?: boolean;
    };
    assert.equal(fullLex.truncated, undefined);
    assert.equal(fullLex.text.length, fullLex.total_chars);
    assert.ok(fullLex.text.includes("Proverbs 4:7 (of wisdom)."));
    assert.equal(fullTopical.truncated, undefined);
    assert.equal(fullTopical.text.length, fullTopical.total_chars);
    assert.ok(fullTopical.text.includes("Philippians 1:6"));
    assert.equal("help" in fullOut, false);
  });

  it("omits truncated flag and truncation hints when lexicon sections are already under 1,000 characters", async () => {
    const shortHtml = `
      <html><body><div id="leftbox"><div class="padleft">
        <div class="vheading">Lexical Summary</div>
        <div align="left"><span class="toptitle2">short: brief entry</span></div>
        <p><span class="tophdg">Transliteration: </span>short<br></p>
        <div class="vheading2">Brown-Driver-Briggs</div>
        <p>A concise Brown-Driver-Briggs entry well below one thousand characters.</p>
        <div class="vheading2">Topical Lexicon</div>
        <p>A short topical overview.</p>
      </div></div></body></html>
    `;
    const recorded = createFixtureFetch({
      "/hebrew/999.htm": { body: shortHtml },
    });

    const entry = await defineStrongs("H999", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.ok(entry.lexicon);
    assert.equal(entry.lexicon.truncated, undefined);
    assert.equal(entry.lexicon.total_chars, entry.lexicon.text.length);
    assert.ok(entry.topical_lexicon);
    assert.equal(entry.topical_lexicon.truncated, undefined);
    assert.equal(entry.topical_lexicon.total_chars, entry.topical_lexicon.text.length);
    assert.equal(entry.help, undefined);
  });
});

describe("biblehub define — --section filtering and validation (Ticket #7)", () => {
  it("returns only the requested section untruncated for each valid section name and supports comma-separated lists", async () => {
    const recorded = createFixtureFetch({
      "/greek/3056.htm": { body: greek3056Html },
    });

    // --section lexicon returns full untruncated Thayer's only
    const ioLex = createRecorder();
    const lexCode = await runCli(["define", "G3056", "--section", "lexicon", "--json"], {
      fetch: recorded.fetch,
      stdout: ioLex.stdout,
      stderr: ioLex.stderr,
      env: testCache.env,
    });
    assert.equal(lexCode, 0);
    assert.equal(ioLex.getStderr(), "");
    const lexOut = JSON.parse(ioLex.getStdout()) as Record<string, unknown>;
    assert.equal(lexOut.strongs, "G3056");
    assert.equal(lexOut.language, "greek");
    assert.equal("summary" in lexOut, false);
    assert.equal("strongs_concordance" in lexOut, false);
    assert.equal("helps_word_studies" in lexOut, false);
    assert.equal("nas_concordance" in lexOut, false);
    assert.equal("topical_lexicon" in lexOut, false);
    assert.equal("forms_and_transliterations" in lexOut, false);
    assert.equal("help" in lexOut, false);
    const lexSection = lexOut.lexicon as {
      source: string;
      text: string;
      total_chars: number;
      truncated?: boolean;
    };
    assert.equal(lexSection.source, "Thayer's Greek Lexicon");
    assert.equal(lexSection.truncated, undefined);
    assert.equal(lexSection.text.length, lexSection.total_chars);
    assert.ok(lexSection.text.includes("see Sophocles Lexicon, under the word, 10)."));

    // --section topical returns full untruncated Topical Lexicon only (from cache)
    const topicalOnly = await defineStrongs("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
      section: "topical",
    });
    assert.equal(topicalOnly.summary, undefined);
    assert.equal(topicalOnly.lexicon, undefined);
    assert.ok(topicalOnly.topical_lexicon);
    assert.equal(topicalOnly.topical_lexicon.truncated, undefined);
    assert.equal(
      topicalOnly.topical_lexicon.text.length,
      topicalOnly.topical_lexicon.total_chars,
    );
    assert.ok(topicalOnly.topical_lexicon.text.includes("faith becomes sight."));
    assert.equal(topicalOnly.help, undefined);

    // Individual sections: summary, strongs, helps, nas
    const summaryOnly = await defineStrongs("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
      section: "summary",
    });
    assert.equal(summaryOnly.summary?.original_word, "λόγος");
    assert.equal(summaryOnly.strongs_concordance, undefined);
    assert.equal(summaryOnly.lexicon, undefined);

    const strongsOnly = await defineStrongs("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
      section: "strongs",
    });
    assert.ok(strongsOnly.strongs_concordance?.includes("From lego"));
    assert.equal(strongsOnly.summary, undefined);

    const helpsOnly = await defineStrongs("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
      section: "helps",
    });
    assert.ok(helpsOnly.helps_word_studies?.includes("3056 lógos"));
    assert.equal(helpsOnly.summary, undefined);

    const nasOnly = await defineStrongs("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
      section: "nas",
    });
    assert.equal(nasOnly.nas_concordance?.translations.length, 38);
    assert.equal(nasOnly.summary, undefined);

    // Comma-separated sections via CLI (case-insensitive)
    const ioMulti = createRecorder();
    const multiCode = await runCli(
      ["define", "G3056", "--section", "SUMMARY,lexicon", "--json"],
      {
        fetch: recorded.fetch,
        stdout: ioMulti.stdout,
        stderr: ioMulti.stderr,
        env: testCache.env,
      },
    );
    assert.equal(multiCode, 0);
    assert.equal(ioMulti.getStderr(), "");
    const multiOut = JSON.parse(ioMulti.getStdout()) as Record<string, unknown>;
    assert.ok(multiOut.summary);
    assert.ok(multiOut.lexicon);
    assert.equal((multiOut.lexicon as { truncated?: boolean }).truncated, undefined);
    assert.equal("strongs_concordance" in multiOut, false);
    assert.equal("helps_word_studies" in multiOut, false);
    assert.equal("nas_concordance" in multiOut, false);
    assert.equal("topical_lexicon" in multiOut, false);
    assert.equal("help" in multiOut, false);

    // Repeated --section flags merge all requested sections
    const ioRepeated = createRecorder();
    const repeatedCode = await runCli(
      ["define", "G3056", "--section", "summary", "--section", "lexicon", "--json"],
      {
        fetch: recorded.fetch,
        stdout: ioRepeated.stdout,
        stderr: ioRepeated.stderr,
        env: testCache.env,
      },
    );
    assert.equal(repeatedCode, 0);
    assert.equal(ioRepeated.getStderr(), "");
    const repeatedOut = JSON.parse(ioRepeated.getStdout()) as Record<string, unknown>;
    assert.ok(repeatedOut.summary);
    assert.ok(repeatedOut.lexicon);
    assert.equal("nas_concordance" in repeatedOut, false);

    // --section all returns everything untruncated with no truncation hints
    const allEntry = await defineStrongs("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
      section: "all",
    });
    assert.ok(allEntry.summary);
    assert.ok(allEntry.strongs_concordance);
    assert.ok(allEntry.helps_word_studies);
    assert.ok(allEntry.nas_concordance);
    assert.ok(allEntry.lexicon);
    assert.equal(allEntry.lexicon.truncated, undefined);
    assert.equal(allEntry.lexicon.text.length, allEntry.lexicon.total_chars);
    assert.ok(allEntry.topical_lexicon);
    assert.equal(allEntry.topical_lexicon.truncated, undefined);
    assert.ok(allEntry.forms_and_transliterations);
    assert.equal(allEntry.help, undefined);

    // Only 1 upstream fetch across all section queries thanks to raw HTML caching
    assert.equal(recorded.requests.length, 1);
  });

  it("rejects invalid --section values with INVALID_SECTION (exit code 2), listing valid section names before any HTTP call", async () => {
    const recorded = createFixtureFetch({
      "/greek/3056.htm": { body: greek3056Html },
    });

    for (const badSection of ["thayers", "bdb", "summary,bogus", "summary,", ""]) {
      const io = createRecorder();
      const args =
        badSection === ""
          ? ["define", "G3056", "--section="]
          : ["define", "G3056", "--section", badSection];
      const code = await runCli(args, {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
        env: testCache.env,
      });

      assert.equal(code, 2, `Expected exit 2 for --section "${badSection}"`);
      assert.equal(io.getStderr(), "");
      const parsed = decode(io.getStdout()) as Record<string, unknown>;
      assert.equal(typeof parsed.error, "string");
      assert.equal(typeof parsed.help, "string");

      if (badSection !== "") {
        assert.equal(parsed.code, "INVALID_SECTION");
        for (const valid of ["summary", "strongs", "helps", "nas", "lexicon", "topical", "all"]) {
          assert.ok(
            String(parsed.help).includes(valid),
            `Expected help to list valid section "${valid}", got: ${String(parsed.help)}`,
          );
        }
      }
    }

    // Core API also rejects empty string / empty array / unknown section synchronously before fetch
    await assert.rejects(
      () => defineStrongs("G3056", { fetch: recorded.fetch, env: testCache.env, section: "" }),
      (err: unknown) =>
        err instanceof BibleHubError &&
        err.code === "INVALID_SECTION" &&
        err.exitCode === 2,
    );

    assert.equal(recorded.requests.length, 0);
  });

  it("returns an explicit note when a requested section is absent on that Strong's entry (e.g. helps on Hebrew H7225)", async () => {
    const recorded = createFixtureFetch({
      "/hebrew/7225.htm": { body: hebrew7225Html },
    });

    const entry = await defineStrongs("H7225", {
      fetch: recorded.fetch,
      env: testCache.env,
      section: "helps",
    });

    assert.equal(entry.strongs, "H7225");
    assert.equal(entry.helps_word_studies, undefined);
    assert.equal(typeof entry.note, "string");
    assert.ok(entry.note?.includes("helps"));
    assert.ok(entry.note?.includes("H7225"));
    assert.ok(entry.note?.includes("lexicon"));
  });
});

describe("biblehub define — homograph sub-entries (H1254a) (Ticket #7)", () => {
  it("fetches /hebrew/1254a.htm, parses homograph summary and NAS counts faithfully, and attaches base_entry H1254 + AXI help hint", async () => {
    const recorded = createFixtureFetch({
      "/hebrew/1254a.htm": { body: hebrew1254aHtml },
    });

    const entry = await defineStrongs("H1254A", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/hebrew/1254a.htm",
    ]);
    assert.equal(entry.strongs, "H1254a");
    assert.equal(entry.language, "hebrew");
    assert.equal(entry.base_entry, "H1254");

    assert.deepEqual(entry.summary, {
      title: "bara: to shape, create",
      transliteration: "bara",
      definition: "to shape, create",
    });

    assert.deepEqual(entry.nas_concordance, {
      word_origin: "a prim. root",
      definition: "to shape, create",
      translations: [
        { rendering: "brings about", count: 1 },
        { rendering: "clear", count: 2 },
        { rendering: "create", count: 6 },
        { rendering: "created", count: 32 },
        { rendering: "creates", count: 1 },
        { rendering: "creating", count: 3 },
        { rendering: "Creator", count: 4 },
        { rendering: "cut them down", count: 1 },
        { rendering: "make", count: 2 },
        { rendering: "produced", count: 1 },
      ],
    });

    assert.equal(entry.strongs_concordance, undefined);
    assert.equal(entry.helps_word_studies, undefined);
    assert.equal(entry.lexicon, undefined);
    assert.equal(entry.topical_lexicon, undefined);

    assert.ok(Array.isArray(entry.help));
    assert.equal(entry.help.length, 1);
    assert.ok(!entry.help[0]!.includes("biblehub "));
    assert.ok(entry.help[0]!.includes("H1254"));
    assert.ok(entry.help[0]!.includes("Brown-Driver-Briggs"));
    assert.ok(entry.help[0]!.includes("Topical Lexicon"));
  });

  it("outputs identical TOON and --json for `biblehub define H1254a` and preserves base_entry + hint under --full and --section", async () => {
    const recorded = createFixtureFetch({
      "/hebrew/1254a.htm": { body: hebrew1254aHtml },
    });

    const ioToon = createRecorder();
    const toonCode = await runCli(["define", "h1254a"], {
      fetch: recorded.fetch,
      stdout: ioToon.stdout,
      stderr: ioToon.stderr,
      env: testCache.env,
    });
    assert.equal(toonCode, 0);
    assert.equal(ioToon.getStderr(), "");
    const toonOut = decode(ioToon.getStdout()) as Record<string, unknown>;
    assert.equal(toonOut.strongs, "H1254a");
    assert.equal(toonOut.base_entry, "H1254");

    const ioJson = createRecorder();
    const jsonCode = await runCli(["define", "H1254a", "--json"], {
      fetch: recorded.fetch,
      stdout: ioJson.stdout,
      stderr: ioJson.stderr,
      env: testCache.env,
    });
    assert.equal(jsonCode, 0);
    assert.equal(ioJson.getStderr(), "");
    assert.deepEqual(JSON.parse(ioJson.getStdout()), toonOut);

    // --full on H1254a keeps base_entry and pointer hint (no truncation hints)
    const fullHomograph = await defineStrongs("H1254a", {
      fetch: recorded.fetch,
      env: testCache.env,
      full: true,
    });
    assert.equal(fullHomograph.base_entry, "H1254");
    assert.ok(
      fullHomograph.help?.some((h) => h.includes("H1254") && !h.includes("biblehub ")),
    );

    // --section lexicon on H1254a reports explicit note + base_entry pointer hint
    const ioMissingLex = createRecorder();
    const missingLexCode = await runCli(
      ["define", "H1254a", "--section", "lexicon", "--json"],
      {
        fetch: recorded.fetch,
        stdout: ioMissingLex.stdout,
        stderr: ioMissingLex.stderr,
        env: testCache.env,
      },
    );
    assert.equal(missingLexCode, 0);
    const missingLexOut = JSON.parse(ioMissingLex.getStdout()) as Record<
      string,
      unknown
    >;
    assert.equal(missingLexOut.base_entry, "H1254");
    assert.ok(String(missingLexOut.note).includes("lexicon"));
    assert.ok(
      (missingLexOut.help as string[]).some((h) =>
        h.includes("biblehub define H1254"),
      ),
    );

    // All served from single cached fetch
    assert.equal(recorded.requests.length, 1);
  });
});
