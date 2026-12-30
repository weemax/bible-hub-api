import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import { readPassage } from "../src/index.js";
import {
  createFixtureFetch,
  createTempCacheDir,
  loadFixtureHtml,
} from "./helpers/fixtures.js";

const john1BsbHtml = loadFixtureHtml("bsb/john/1.htm");
const psalm23BsbHtml = loadFixtureHtml("bsb/psalms/23.htm");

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

describe("biblehub read (BSB) — full chapter", () => {
  it("fetches /bsb/john/1.htm through the fetch seam and parses headings, all 51 verses, and footnotes", async () => {
    const recorded = createFixtureFetch({
      "/bsb/john/1.htm": { body: john1BsbHtml },
    });

    const passage = await readPassage("John 1", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual(recorded.requests, ["https://biblehub.com/bsb/john/1.htm"]);
    assert.equal(passage.passage, "John 1");
    assert.equal(passage.translation, "BSB");
    assert.equal(passage.translation_name, "Berean Standard Bible");

    assert.deepEqual(passage.headings, [
      { before_verse: 1, text: "The Beginning" },
      { before_verse: 6, text: "The Witness of John" },
      { before_verse: 14, text: "The Word Became Flesh" },
      { before_verse: 19, text: "The Mission of John the Baptist" },
      { before_verse: 29, text: "Jesus the Lamb of God" },
      { before_verse: 35, text: "The First Disciples" },
      { before_verse: 43, text: "Jesus Calls Philip and Nathanael" },
    ]);

    assert.equal(passage.verses.length, 51);
    assert.deepEqual(passage.verses[0], {
      verse: 1,
      text: "In the beginning was the Word, and the Word was with God, and the Word was God.",
    });
    assert.deepEqual(passage.verses[4], {
      verse: 5,
      text: "The Light shines in the darkness, and the darkness has not overcome it.",
    });
    // Multi-paragraph verse (v.21)
    assert.deepEqual(passage.verses[20], {
      verse: 21,
      text: "“Then who are you?” they inquired. “Are you Elijah?” He said, “I am not.” “Are you the Prophet?” He answered, “No.”",
    });
    // Footnote marker right before closing quote (v.34)
    assert.deepEqual(passage.verses[33], {
      verse: 34,
      text: "I have seen and testified that this is the Son of God.”",
    });
    // Red-letter span wrapping span.reftext (v.39)
    assert.deepEqual(passage.verses[38], {
      verse: 39,
      text: "“Come and see,” He replied. So they went and saw where He was staying, and spent that day with Him. It was about the tenth hour.",
    });
    assert.deepEqual(passage.verses[50], {
      verse: 51,
      text: "Then He declared, “Truly, truly, I tell you, you will all see heaven open and the angels of God ascending and descending on the Son of Man.”",
    });

    assert.equal(passage.footnotes.length, 10);
    assert.deepEqual(passage.footnotes[0], {
      verse: 5,
      marker: "a",
      text: "Or comprehended",
    });
    assert.deepEqual(passage.footnotes[3], {
      verse: 18,
      marker: "d",
      text: "Or but the only begotten God, who; BYZ and TR but the only begotten Son, who",
    });
    assert.deepEqual(passage.footnotes[9], {
      verse: 51,
      marker: "j",
      text: "See Genesis 28:12.",
    });
  });

  it("outputs TOON by default and valid JSON with --json via `biblehub read \"John 1\"`", async () => {
    const recordedToon = createFixtureFetch({
      "/bsb/john/1.htm": { body: john1BsbHtml },
    });
    const ioToon = createRecorder();

    const codeToon = await runCli(["read", "John 1"], {
      fetch: recordedToon.fetch,
      stdout: ioToon.stdout,
      stderr: ioToon.stderr,
      env: testCache.env,
    });

    assert.equal(codeToon, 0);
    assert.equal(ioToon.getStderr(), "");
    const decodedToon = decode(ioToon.getStdout()) as Record<string, unknown>;
    assert.equal(decodedToon.passage, "John 1");
    assert.equal(decodedToon.translation, "BSB");
    assert.equal((decodedToon.verses as unknown[]).length, 51);
    assert.equal((decodedToon.headings as unknown[]).length, 7);
    assert.equal((decodedToon.footnotes as unknown[]).length, 10);

    const recordedJson = createFixtureFetch({
      "/bsb/john/1.htm": { body: john1BsbHtml },
    });
    const ioJson = createRecorder();

    const codeJson = await runCli(["read", "John 1", "--json"], {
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

describe("biblehub read (BSB) — single verse, ranges, and poetry", () => {
  it('fetches the chapter page and slices to a single verse for `biblehub read "John 1:1"`', async () => {
    const recorded = createFixtureFetch({
      "/bsb/john/1.htm": { body: john1BsbHtml },
    });
    const io = createRecorder();

    const code = await runCli(["read", "John 1:1"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    assert.deepEqual(recorded.requests, ["https://biblehub.com/bsb/john/1.htm"]);

    const decoded = decode(io.getStdout()) as Record<string, unknown>;
    assert.deepEqual(decoded, {
      passage: "John 1:1",
      translation: "BSB",
      translation_name: "Berean Standard Bible",
      headings: [{ before_verse: 1, text: "The Beginning" }],
      verses: [
        {
          verse: 1,
          text: "In the beginning was the Word, and the Word was with God, and the Word was God.",
        },
      ],
      footnotes: [],
    });
  });

  it('fetches the chapter page and slices verses, headings, and footnotes for `biblehub read "John 1:1-5"`', async () => {
    const recorded = createFixtureFetch({
      "/bsb/john/1.htm": { body: john1BsbHtml },
    });
    const io = createRecorder();

    const code = await runCli(["read", "John 1:1-5", "--json"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });

    assert.equal(code, 0);
    assert.equal(io.getStderr(), "");
    assert.deepEqual(recorded.requests, ["https://biblehub.com/bsb/john/1.htm"]);

    const parsed = JSON.parse(io.getStdout()) as Record<string, unknown>;
    assert.deepEqual(parsed, {
      passage: "John 1:1-5",
      translation: "BSB",
      translation_name: "Berean Standard Bible",
      headings: [{ before_verse: 1, text: "The Beginning" }],
      verses: [
        {
          verse: 1,
          text: "In the beginning was the Word, and the Word was with God, and the Word was God.",
        },
        {
          verse: 2,
          text: "He was with God in the beginning.",
        },
        {
          verse: 3,
          text: "Through Him all things were made, and without Him nothing was made that has been made.",
        },
        {
          verse: 4,
          text: "In Him was life, and that life was the light of men.",
        },
        {
          verse: 5,
          text: "The Light shines in the darkness, and the darkness has not overcome it.",
        },
      ],
      footnotes: [{ verse: 5, marker: "a", text: "Or comprehended" }],
    });
  });

  it("supports en-dash ranges and mid-chapter slicing (John 1:14–18)", async () => {
    const recorded = createFixtureFetch({
      "/bsb/john/1.htm": { body: john1BsbHtml },
    });

    const passage = await readPassage("John 1:14–18", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(passage.passage, "John 1:14-18");
    assert.deepEqual(passage.headings, [
      { before_verse: 14, text: "The Word Became Flesh" },
    ]);
    assert.deepEqual(
      passage.verses.map((v) => v.verse),
      [14, 15, 16, 17, 18],
    );
    assert.deepEqual(
      passage.footnotes.map((f) => `${f.verse}${f.marker}`),
      ["14b", "14c", "18d", "18e"],
    );
  });

  it("parses Psalm superscription (<p class=pshdg> with empty reftext) and poetry indents in Psalms 23", async () => {
    const recorded = createFixtureFetch({
      "/bsb/psalms/23.htm": { body: psalm23BsbHtml },
    });

    const passage = await readPassage("Psalms 23", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.equal(passage.passage, "Psalms 23");
    assert.deepEqual(passage.headings, [
      { before_verse: 1, text: "The LORD Is My Shepherd" },
      { before_verse: 1, text: "A Psalm of David." },
    ]);
    assert.equal(passage.verses.length, 6);
    assert.deepEqual(passage.verses[0], {
      verse: 1,
      text: "The LORD is my shepherd; I shall not want.",
    });
    assert.deepEqual(passage.verses[5], {
      verse: 6,
      text: "Surely goodness and mercy will follow me all the days of my life, and I will dwell in the house of the LORD forever.",
    });
    assert.deepEqual(passage.footnotes, [
      { verse: 1, marker: "a", text: "See Revelation 7:17." },
      { verse: 4, marker: "b", text: "Or the valley of deep darkness" },
      { verse: 6, marker: "c", text: "Literally for a length of days" },
    ]);
  });
});
