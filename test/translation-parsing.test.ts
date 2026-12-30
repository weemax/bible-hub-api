import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import { isBibleHubError, parseChapterHtml, readPassage } from "../src/index.js";
import {
  createFixtureFetch,
  createTempCacheDir,
  loadFixtureHtml,
} from "./helpers/fixtures.js";

const nivJohn1Html = loadFixtureHtml("niv/john/1.htm");
const esvJohn1Html = loadFixtureHtml("esv/john/1.htm");
const nasb2020John1Html = loadFixtureHtml("nasb_/john/1.htm");
const nasb95John1Html = loadFixtureHtml("nasb/john/1.htm");
const kjvJohn1Html = loadFixtureHtml("kjv/john/1.htm");
const bsbMatt17Html = loadFixtureHtml("bsb/matthew/17.htm");
const nivMatt17Html = loadFixtureHtml("niv/matthew/17.htm");
const kjvMatt17Html = loadFixtureHtml("kjv/matthew/17.htm");
const weyGenesis1Html = loadFixtureHtml("wey/genesis/1.htm");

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

describe("multi-translation chapter HTML parsing (real fixtures)", () => {
  it("parses NIV John 1 (p.sectionhead, span.nivfootnote, span.mainfootnotes)", async () => {
    const recorded = createFixtureFetch({
      "/niv/john/1.htm": { body: nivJohn1Html },
    });

    const passage = await readPassage("John 1", {
      translation: "niv",
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(passage.translation, "NIV");
    assert.equal(passage.translation_name, "New International Version");
    assert.equal(passage.verses.length, 51);
    assert.equal(
      passage.verses[0]?.text,
      "In the beginning was the Word, and the Word was with God, and the Word was God.",
    );
    assert.equal(
      passage.verses[4]?.text,
      "The light shines in the darkness, and the darkness has not overcome it.",
    );
    assert.equal(passage.headings.length, 5);
    assert.deepEqual(passage.headings[0], {
      before_verse: 1,
      text: "The Word Became Flesh",
    });
    assert.equal(passage.footnotes.length, 11);
    assert.equal(passage.footnotes[0]?.verse, 5);
    assert.equal(passage.footnotes[0]?.marker, "a");
    assert.ok(passage.footnotes[0]?.text.includes("understood"));
  });

  it("parses ESV John 1 (p.heading, p.regular, span.woc, span.footnote, span.mainfootnotes)", async () => {
    const recorded = createFixtureFetch({
      "/esv/john/1.htm": { body: esvJohn1Html },
    });

    const passage = await readPassage("John 1", {
      translation: "esv",
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(passage.translation, "ESV");
    assert.equal(passage.translation_name, "English Standard Version");
    assert.equal(passage.verses.length, 51);
    assert.equal(
      passage.verses[3]?.text,
      "In him was life, and the life was the light of men.",
    );
    assert.equal(passage.headings.length, 5);
    assert.deepEqual(passage.headings[0], {
      before_verse: 1,
      text: "The Word Became Flesh",
    });
    assert.equal(passage.footnotes.length, 13);
    assert.deepEqual(passage.footnotes[0], {
      verse: 4,
      marker: "a",
      text: "Or was not any thing made. That which has been made was life in him",
    });
  });

  it("parses NASB 2020 (no div.chap, unclosed <MG...> tags, bracketed footnotes directly in div.padleft)", async () => {
    const recorded = createFixtureFetch({
      "/nasb_/john/1.htm": { body: nasb2020John1Html },
    });

    const passage = await readPassage("John 1", {
      translation: "nasb",
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual(recorded.requests, ["https://biblehub.com/nasb_/john/1.htm"]);
    assert.equal(passage.translation, "NASB");
    assert.equal(passage.translation_name, "New American Standard Bible");
    assert.equal(passage.verses.length, 51);
    assert.equal(
      passage.verses[0]?.text,
      "In the beginning was the Word, and the Word was with God, and the Word was God.",
    );
    assert.equal(passage.verses[1]?.text, "He was in the beginning with God.");
    assert.equal(
      passage.verses[4]?.text,
      "And the Light shines in the darkness, and the darkness did not grasp it.",
    );
    assert.ok(!passage.verses.some((v) => v.text.includes("<MG")));
    assert.equal(passage.headings.length, 4);
    assert.deepEqual(passage.headings[0], {
      before_verse: 6,
      text: "The Witness John the Baptist",
    });
    assert.equal(passage.footnotes.length, 39);
    assert.deepEqual(passage.footnotes[0], {
      verse: 2,
      marker: "a",
      text: "Lit This one",
    });
    assert.deepEqual(passage.footnotes[38], {
      verse: 43,
      marker: "am",
      text: "Or resolved",
    });
  });

  it("parses NASB 1995 (legacy <font> headings, small-caps <font size=1>, Win-1252 entities)", async () => {
    const recorded = createFixtureFetch({
      "/nasb/john/1.htm": { body: nasb95John1Html },
    });

    const passage = await readPassage("John 1", {
      translation: "nasb95",
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual(recorded.requests, ["https://biblehub.com/nasb/john/1.htm"]);
    assert.equal(passage.translation, "NASB95");
    assert.equal(passage.translation_name, "NASB 1995");
    assert.equal(passage.verses.length, 51);
    assert.deepEqual(passage.headings, [
      { before_verse: 1, text: "The Deity of Jesus Christ" },
      { before_verse: 6, text: "The Witness John" },
      { before_verse: 14, text: "The Word Made Flesh" },
      { before_verse: 19, text: "The Testimony of John" },
      { before_verse: 35, text: "Jesus’ Public Ministry, First Converts" },
    ]);
    assert.equal(
      passage.verses[22]?.text,
      "He said, “I am A VOICE OF ONE CRYING IN THE WILDERNESS, ‘MAKE STRAIGHT THE WAY OF THE LORD,’ as Isaiah the prophet said.”",
    );
    assert.equal(passage.footnotes.length, 0);
  });

  it("parses KJV John 1 (p.hdg with nested p.cross stripped cleanly, supplied <i> words preserved)", async () => {
    const recorded = createFixtureFetch({
      "/kjv/john/1.htm": { body: kjvJohn1Html },
    });

    const passage = await readPassage("John 1", {
      translation: "kjv",
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(passage.translation, "KJV");
    assert.equal(passage.verses.length, 51);
    assert.equal(passage.headings.length, 7);
    assert.deepEqual(passage.headings[0], {
      before_verse: 1,
      text: "The Beginning",
    });
    assert.equal(
      passage.verses[5]?.text,
      "There was a man sent from God, whose name was John.",
    );
    assert.equal(passage.footnotes.length, 0);
  });
});

describe("omitted verses (Matthew 17:21 across BSB, NIV, and KJV)", () => {
  it("returns an explicit omitted-verse representation and footnote for Matthew 17:21 in BSB", async () => {
    const recorded = createFixtureFetch({
      "/bsb/matthew/17.htm": { body: bsbMatt17Html },
    });

    const passage = await readPassage("Matthew 17:21", {
      translation: "bsb",
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(passage.passage, "Matthew 17:21");
    assert.equal(passage.translation, "BSB");
    assert.deepEqual(passage.verses, [{ verse: 21, text: "", omitted: true }]);
    assert.deepEqual(passage.omitted_verses, [21]);
    assert.ok(passage.note?.includes("21"));
    assert.ok(passage.note?.includes("BSB"));
    assert.equal(passage.footnotes.length, 1);
    assert.equal(passage.footnotes[0]?.verse, 20);
    assert.equal(passage.footnotes[0]?.marker, "c");
    assert.ok(
      passage.footnotes[0]?.text.includes(
        "21 But this kind does not come out except by prayer and fasting",
      ),
    );
  });

  it("returns an explicit omitted-verse representation and verse-21 footnote for Matthew 17:21 in NIV", async () => {
    const recorded = createFixtureFetch({
      "/niv/matthew/17.htm": { body: nivMatt17Html },
    });
    const io = createRecorder();

    const code = await runCli(["read", "Matthew 17:21", "--translation", "niv"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    const decoded = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(decoded.passage, "Matthew 17:21");
    assert.equal(decoded.translation, "NIV");
    assert.deepEqual(decoded.verses, [{ verse: 21, text: "", omitted: true }]);
    assert.deepEqual(decoded.omitted_verses, [21]);
    assert.equal(typeof decoded.note, "string");
    assert.deepEqual(decoded.footnotes, [
      {
        verse: 21,
        marker: "a",
        text: "Some manuscripts include here words similar to Mark 9:29.",
      },
    ]);
  });

  it("returns Matthew 17:21 in full for KJV without omitted markers", async () => {
    const recorded = createFixtureFetch({
      "/kjv/matthew/17.htm": { body: kjvMatt17Html },
    });

    const passage = await readPassage("Matthew 17:21", {
      translation: "kjv",
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(passage.passage, "Matthew 17:21");
    assert.equal(passage.translation, "KJV");
    assert.deepEqual(passage.verses, [
      {
        verse: 21,
        text: "Howbeit this kind goeth not out but by prayer and fasting.",
      },
    ]);
    assert.equal(passage.omitted_verses, undefined);
    assert.equal(passage.note, undefined);
  });

  it("handles ranges spanning an omitted verse (Matthew 17:20-22) cleanly in BSB and NIV", async () => {
    const recorded = createFixtureFetch({
      "/bsb/matthew/17.htm": { body: bsbMatt17Html },
      "/niv/matthew/17.htm": { body: nivMatt17Html },
    });

    const bsbRange = await readPassage("Matthew 17:20-22", {
      translation: "bsb",
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.deepEqual(
      bsbRange.verses.map((v) => ({ verse: v.verse, omitted: v.omitted ?? false })),
      [
        { verse: 20, omitted: false },
        { verse: 21, omitted: true },
        { verse: 22, omitted: false },
      ],
    );
    assert.ok(bsbRange.verses[0]?.text.includes("mustard seed"));
    assert.equal(bsbRange.verses[1]?.text, "");
    assert.ok(bsbRange.verses[2]?.text.includes("Galilee"));
    assert.deepEqual(bsbRange.omitted_verses, [21]);
    assert.deepEqual(bsbRange.headings, [
      { before_verse: 22, text: "The Second Prediction of the Passion" },
    ]);

    const nivRange = await readPassage("Matthew 17:20-22", {
      translation: "niv",
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.deepEqual(
      nivRange.verses.map((v) => ({ verse: v.verse, omitted: v.omitted ?? false })),
      [
        { verse: 20, omitted: false },
        { verse: 21, omitted: true },
        { verse: 22, omitted: false },
      ],
    );
    assert.deepEqual(nivRange.omitted_verses, [21]);
    assert.equal(nivRange.footnotes.length, 1);
    assert.equal(nivRange.footnotes[0]?.verse, 21);
  });

  it("still returns PASSAGE_NOT_FOUND (exit 1) for genuinely out-of-range Matthew 17:99", async () => {
    const recorded = createFixtureFetch({
      "/bsb/matthew/17.htm": { body: bsbMatt17Html },
    });
    const io = createRecorder();

    const code = await runCli(["read", "Matthew 17:99"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 1);
    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.code, "PASSAGE_NOT_FOUND");
  });
});

describe("NT-only / OT-only translations and empty HTTP 200 fallback pages", () => {
  it("fails loudly with TRANSLATION_UNSUPPORTED (exit 1) for Weymouth (wey) on Old Testament Genesis 1", async () => {
    const recorded = createFixtureFetch({
      "/wey/genesis/1.htm": { body: weyGenesis1Html },
    });

    for (const slug of ["weymouth", "wey"]) {
      const io = createRecorder();
      const code = await runCli(["read", "Genesis 1", "--translation", slug], {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
      });

      assert.equal(code, 1, `Expected exit 1 for translation "${slug}" on Genesis 1`);
      assert.equal(io.getStderr(), "");
      const parsed = decode(io.getStdout()) as Record<string, unknown>;
      assert.equal(parsed.code, "TRANSLATION_UNSUPPORTED");
      assert.ok(String(parsed.error).includes("Weymouth"));
      assert.ok(String(parsed.help).includes("--translation bsb"));
    }

    assert.equal(recorded.requests.length, 0);
  });

  it("fails loudly with TRANSLATION_UNSUPPORTED (exit 1) for OT-only JPS on New Testament John 1", async () => {
    const recorded = createFixtureFetch({});
    const io = createRecorder();

    const code = await runCli(["read", "John 1", "--translation", "jps"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 1);
    assert.equal(recorded.requests.length, 0);
    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.code, "TRANSLATION_UNSUPPORTED");
    assert.ok(String(parsed.error).includes("JPS"));
  });

  it("rejects the real Weymouth Genesis 1 empty-200 fallback fixture with PARSE_ERROR (non-empty verse invariant)", async () => {
    // Directly through parseChapterHtml
    assert.throws(
      () => parseChapterHtml(weyGenesis1Html, "Genesis 1 (WEY)"),
      (err: unknown) => isBibleHubError(err) && err.code === "PARSE_ERROR" && err.exitCode === 1,
    );

    // Through the public fetch seam if an upstream HTTP 200 page serves an empty fallback like wey/genesis/1.htm
    const recorded = createFixtureFetch({
      "/bsb/genesis/1.htm": { body: weyGenesis1Html },
    });
    const io = createRecorder();

    const code = await runCli(["read", "Genesis 1"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 1);
    assert.equal(recorded.requests.length, 1);
    const parsed = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(parsed.code, "PARSE_ERROR");
  });
});
