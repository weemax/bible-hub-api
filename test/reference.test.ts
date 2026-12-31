import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import {
  BOOKS,
  isBibleHubError,
  lookupBook,
  parsePassageReference,
  readPassage,
} from "../src/index.js";
import { createRecorder } from "./helpers/cli.js";
import {
  createFixtureFetch,
  createTempCacheDir,
  loadFixtureHtml,
} from "./helpers/fixtures.js";

const jude1BsbHtml = loadFixtureHtml("bsb/jude/1.htm");

let testCache: ReturnType<typeof createTempCacheDir>;

beforeEach(() => {
  testCache = createTempCacheDir();
});

afterEach(() => {
  testCache.cleanup();
});

describe("66-book canonical catalog and book lookup", () => {
  it("contains all 66 Protestant canonical books (39 OT + 27 NT) in canonical order", () => {
    assert.equal(BOOKS.length, 66);
    assert.equal(BOOKS.filter((b) => b.testament === "ot").length, 39);
    assert.equal(BOOKS.filter((b) => b.testament === "nt").length, 27);
    assert.equal(BOOKS[0]?.slug, "genesis");
    assert.equal(BOOKS[38]?.slug, "malachi");
    assert.equal(BOOKS[39]?.slug, "matthew");
    assert.equal(BOOKS[65]?.slug, "revelation");
  });

  it("normalizes full names, abbreviations, Roman/Arabic prefixes, and alternate names", () => {
    const cases: Array<[string, string, number, number | undefined, number | undefined, string]> = [
      ["1 Cor 13:4-7", "1_corinthians", 13, 4, 7, "1 Corinthians 13:4-7"],
      ["I Cor 13:4-7", "1_corinthians", 13, 4, 7, "1 Corinthians 13:4-7"],
      ["II. Cor. 5:17", "2_corinthians", 5, 17, 17, "2 Corinthians 5:17"],
      ["1Cor 13:4", "1_corinthians", 13, 4, 4, "1 Corinthians 13:4"],
      ["1st Samuel 17:45", "1_samuel", 17, 45, 45, "1 Samuel 17:45"],
      ["Second Kings 2:11", "2_kings", 2, 11, 11, "2 Kings 2:11"],
      ["1_chronicles 29:11", "1_chronicles", 29, 11, 11, "1 Chronicles 29:11"],
      ["Ps 23", "psalms", 23, undefined, undefined, "Psalms 23"],
      ["Psalm 23:1", "psalms", 23, 1, 1, "Psalms 23:1"],
      ["Song of Solomon 2:1", "songs", 2, 1, 1, "Song of Solomon 2:1"],
      ["Song of Songs 2:1", "songs", 2, 1, 1, "Song of Solomon 2:1"],
      ["Canticles 2:1", "songs", 2, 1, 1, "Song of Solomon 2:1"],
      ["SoS 2:1", "songs", 2, 1, 1, "Song of Solomon 2:1"],
      ["Songs 2:1", "songs", 2, 1, 1, "Song of Solomon 2:1"],
      ["Jn 1:1", "john", 1, 1, 1, "John 1:1"],
      ["Is 53:5", "isaiah", 53, 5, 5, "Isaiah 53:5"],
      ["Isa. 40:31", "isaiah", 40, 31, 31, "Isaiah 40:31"],
      ["Phil 4:13", "philippians", 4, 13, 13, "Philippians 4:13"],
      ["Phlm 1:6", "philemon", 1, 6, 6, "Philemon 1:6"],
      ["1 Thess 5:16-18", "1_thessalonians", 5, 16, 18, "1 Thessalonians 5:16-18"],
      ["2 Tim 3:16", "2_timothy", 3, 16, 16, "2 Timothy 3:16"],
      ["I Pet 2:9", "1_peter", 2, 9, 9, "1 Peter 2:9"],
      ["III John 1:2", "3_john", 1, 2, 2, "3 John 1:2"],
      ["Rev 22:21", "revelation", 22, 21, 21, "Revelation 22:21"],
      ["Dan 2:4", "daniel", 2, 4, 4, "Daniel 2:4"],
      ["Hab 2:4", "habakkuk", 2, 4, 4, "Habakkuk 2:4"],
      ["Zeph 3:17", "zephaniah", 3, 17, 17, "Zephaniah 3:17"],
      ["Mal 4:6", "malachi", 4, 6, 6, "Malachi 4:6"],
    ];

    for (const [input, slug, ch, startV, endV, canonical] of cases) {
      const ref = parsePassageReference(input);
      assert.equal(ref.bookSlug, slug, `slug mismatch for "${input}"`);
      assert.equal(ref.chapter, ch, `chapter mismatch for "${input}"`);
      assert.equal(ref.startVerse, startV, `startVerse mismatch for "${input}"`);
      assert.equal(ref.endVerse, endV, `endVerse mismatch for "${input}"`);
      assert.equal(ref.canonical, canonical, `canonical mismatch for "${input}"`);
    }
  });

  it("parses same-chapter ch:v-ch:v ranges as valid single-chapter verse ranges and rejects inverted bounds", () => {
    const range = parsePassageReference("John 1:1-1:5");
    assert.equal(range.bookSlug, "john");
    assert.equal(range.chapter, 1);
    assert.equal(range.startVerse, 1);
    assert.equal(range.endVerse, 5);
    assert.equal(range.canonical, "John 1:1-5");

    const single = parsePassageReference("John 1:1-1:1");
    assert.equal(single.chapter, 1);
    assert.equal(single.startVerse, 1);
    assert.equal(single.endVerse, 1);
    assert.equal(single.canonical, "John 1:1");

    const epistle = parsePassageReference("1 Cor 13:4-13:7");
    assert.equal(epistle.bookSlug, "1_corinthians");
    assert.equal(epistle.chapter, 13);
    assert.equal(epistle.startVerse, 4);
    assert.equal(epistle.endVerse, 7);
    assert.equal(epistle.canonical, "1 Corinthians 13:4-7");

    assert.throws(
      () => parsePassageReference("John 1:5-1:2"),
      (err: unknown) =>
        isBibleHubError(err) &&
        err.code === "INVALID_REFERENCE" &&
        err.exitCode === 2,
    );

    assert.throws(
      () => parsePassageReference("John 1:0-1:5"),
      (err: unknown) =>
        isBibleHubError(err) &&
        err.code === "INVALID_REFERENCE" &&
        err.exitCode === 2,
    );

    assert.throws(
      () => parsePassageReference("John 99:1-99:5"),
      (err: unknown) =>
        isBibleHubError(err) &&
        err.code === "INVALID_REFERENCE" &&
        err.exitCode === 2,
    );
  });

  it("exports lookupBook for reusable book resolution across all 66 books", () => {
    for (const book of BOOKS) {
      assert.equal(lookupBook(book.name)?.slug, book.slug);
      assert.equal(lookupBook(book.slug)?.slug, book.slug);
      const ref = parsePassageReference(`${book.name} ${book.chapters}:1`);
      assert.equal(ref.bookSlug, book.slug);
      assert.equal(ref.testament, book.testament);
    }

    assert.equal(lookupBook("I Cor")?.slug, "1_corinthians");
    assert.equal(lookupBook("Song of Songs")?.slug, "songs");
    assert.equal(lookupBook("NotABook"), undefined);
  });
});

describe("single-chapter book shorthand and explicit references", () => {
  it("accepts chapterless shorthand and explicit chapter 1 for all 5 single-chapter books", () => {
    const cases: Array<[string, string, number | undefined, number | undefined, string]> = [
      ["Jude 4", "jude", 4, 4, "Jude 1:4"],
      ["Jude 1:4", "jude", 4, 4, "Jude 1:4"],
      ["Jude 1", "jude", undefined, undefined, "Jude 1"],
      ["Jude", "jude", undefined, undefined, "Jude 1"],
      ["Jude 1-5", "jude", 1, 5, "Jude 1:1-5"],
      ["Jude 24-25", "jude", 24, 25, "Jude 1:24-25"],
      ["Philemon 12-16", "philemon", 12, 16, "Philemon 1:12-16"],
      ["Phlm 6", "philemon", 6, 6, "Philemon 1:6"],
      ["Obadiah 3", "obadiah", 3, 3, "Obadiah 1:3"],
      ["Obad 1-4", "obadiah", 1, 4, "Obadiah 1:1-4"],
      ["2 John 5", "2_john", 5, 5, "2 John 1:5"],
      ["II John 5-8", "2_john", 5, 8, "2 John 1:5-8"],
      ["3 John 2", "3_john", 2, 2, "3 John 1:2"],
      ["III Jn 1:4", "3_john", 4, 4, "3 John 1:4"],
    ];

    for (const [input, slug, startV, endV, canonical] of cases) {
      const ref = parsePassageReference(input);
      assert.equal(ref.bookSlug, slug, `slug mismatch for "${input}"`);
      assert.equal(ref.chapter, 1, `chapter mismatch for "${input}"`);
      assert.equal(ref.startVerse, startV, `startVerse mismatch for "${input}"`);
      assert.equal(ref.endVerse, endV, `endVerse mismatch for "${input}"`);
      assert.equal(ref.canonical, canonical, `canonical mismatch for "${input}"`);
    }
  });

  it("rejects chapter 2 on single-chapter books with INVALID_REFERENCE", () => {
    assert.throws(
      () => parsePassageReference("Jude 2:1"),
      (err: unknown) => isBibleHubError(err) && err.code === "INVALID_REFERENCE" && err.exitCode === 2,
    );
  });

  it("reads real BSB Jude 1 fixture using shorthand `Jude 4`, range `Jude 24-25`, and full chapter `Jude 1`", async () => {
    const recorded = createFixtureFetch({
      "/bsb/jude/1.htm": { body: jude1BsbHtml },
    });

    const verse4 = await readPassage("Jude 4", {
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.deepEqual(recorded.requests, ["https://biblehub.com/bsb/jude/1.htm"]);
    assert.equal(verse4.passage, "Jude 1:4");
    assert.equal(verse4.verses.length, 1);
    assert.equal(verse4.verses[0]?.verse, 4);
    assert.ok(verse4.verses[0]?.text.includes("certain men have crept in among you unnoticed"));

    const range = await readPassage("Jude 24-25", {
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(range.passage, "Jude 1:24-25");
    assert.deepEqual(range.verses.map((v) => v.verse), [24, 25]);
    assert.ok(range.verses[1]?.text.endsWith("Amen."));

    const io = createRecorder();
    const code = await runCli(["read", "Jude 1"], {
      fetch: recorded.fetch,
      stdout: io.stdout,
      stderr: io.stderr,
      env: testCache.env,
    });
    assert.equal(code, 0);
    const decoded = decode(io.getStdout()) as Record<string, unknown>;
    assert.equal(decoded.passage, "Jude 1");
    assert.equal((decoded.verses as unknown[]).length, 25);
  });
});

describe("cross-chapter ranges", () => {
  it("fails with CROSS_CHAPTER_UNSUPPORTED (exit code 2) for chapter ranges and verse-to-chapter ranges", async () => {
    const recorded = createFixtureFetch({});

    for (const [input, expectedHintA, expectedHintB] of [
      ["John 1:50-2:5", "John 1", "John 2"],
      ["Genesis 1-2", "Genesis 1", "Genesis 2"],
      ["I Cor 1:5-2:3", "1 Corinthians 1", "1 Corinthians 2"],
    ] as const) {
      const io = createRecorder();
      const code = await runCli(["read", input], {
        fetch: recorded.fetch,
        stdout: io.stdout,
        stderr: io.stderr,
      });

      assert.equal(code, 2, `Expected exit 2 for "${input}"`);
      assert.equal(io.getStderr(), "");
      const parsed = decode(io.getStdout()) as Record<string, unknown>;
      assert.equal(parsed.code, "CROSS_CHAPTER_UNSUPPORTED");
      assert.ok(String(parsed.help).includes(expectedHintA));
      assert.ok(String(parsed.help).includes(expectedHintB));
    }

    assert.equal(recorded.requests.length, 0);
  });
});
