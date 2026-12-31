import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import {
  BibleHubError,
  listOccurrences,
  parseStrongsNumber,
} from "../src/index.js";
import { createRecorder } from "./helpers/cli.js";
import {
  createFixtureFetch,
  createTempCacheDir,
  loadFixtureHtml,
} from "./helpers/fixtures.js";

const g3056Html = loadFixtureHtml("greek/strongs_3056.htm");
const h7225Html = loadFixtureHtml("hebrew/strongs_7225.htm");

let testCache: ReturnType<typeof createTempCacheDir>;

beforeEach(() => {
  testCache = createTempCacheDir();
});

afterEach(() => {
  testCache.cleanup();
});

describe("parseStrongsNumber", () => {
  it("normalizes Greek, Hebrew, and homograph Strong's Numbers case-insensitively", () => {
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

  it("rejects malformed Strong's Numbers with INVALID_STRONGS (exit code 2)", () => {
    for (const bad of ["", "3056", "X3056", "G0", "H0", "G-5", "H1254ab", "logos"]) {
      assert.throws(
        () => parseStrongsNumber(bad),
        (err: unknown) =>
          err instanceof BibleHubError &&
          err.code === "INVALID_STRONGS" &&
          err.exitCode === 2 &&
          typeof err.help === "string",
        `Expected INVALID_STRONGS for "${bad}"`,
      );
    }
  });
});

describe("listOccurrences — Greek and Hebrew concordance parsing & caching", () => {
  it("fetches and caches G3056, returning total_occurrences (331), available_occurrences (300), and first 25 occurrences", async () => {
    const recorded = createFixtureFetch({
      "/greek/strongs_3056.htm": { body: g3056Html },
    });

    const first = await listOccurrences("g3056", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/greek/strongs_3056.htm",
    ]);
    assert.equal(first.strongs, "G3056");
    assert.equal(first.language, "greek");
    assert.equal(first.word, "λόγος");
    assert.equal(first.transliteration, "logos");
    assert.equal(first.total_occurrences, 331);
    assert.equal(first.available_occurrences, 300);
    assert.equal(first.offset, 0);
    assert.equal(first.limit, 25);
    assert.equal(first.returned, 25);
    assert.equal(first.occurrences.length, 25);
    assert.deepEqual(first.occurrences[0], {
      reference: "Matthew 5:32",
      book: "matthew",
      morphology: "N-GMS",
      original: "αὐτοῦ παρεκτὸς λόγου πορνείας ποιεῖ",
      nas: "except for [the] reason of unchastity,",
      kjv: "saving for the cause of fornication,",
      int: "of him except on account of sexual immorality causes",
    });
    assert.deepEqual(first.occurrences[1], {
      reference: "Matthew 5:37",
      book: "matthew",
      morphology: "N-NMS",
      original: "δὲ ὁ λόγος ὑμῶν ναὶ",
      nas: "But let your statement be, 'Yes, yes",
      kjv: "let your communication be, Yea,",
      int: "moreover the statement of you Yes",
    });
    assert.ok(first.note?.includes("300"));
    assert.ok(first.help?.includes("offset 25"));
    assert.ok(!first.help?.includes("biblehub "));

    // Repeat call must serve from permanent disk cache with zero additional fetches
    const second = await listOccurrences("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
    });
    assert.equal(recorded.requests.length, 1);
    assert.deepEqual(second, first);
  });

  it("fetches and parses Hebrew H7225 with all 51 occurrences available and first 25 returned", async () => {
    const recorded = createFixtureFetch({
      "/hebrew/strongs_7225.htm": { body: h7225Html },
    });

    const entry = await listOccurrences("H7225", {
      fetch: recorded.fetch,
      env: testCache.env,
    });

    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/hebrew/strongs_7225.htm",
    ]);
    assert.equal(entry.strongs, "H7225");
    assert.equal(entry.language, "hebrew");
    assert.equal(entry.word, "רֵאשִׁית");
    assert.equal(entry.transliteration, "reshith");
    assert.equal(entry.total_occurrences, 51);
    assert.equal(entry.available_occurrences, 51);
    assert.equal(entry.offset, 0);
    assert.equal(entry.limit, 25);
    assert.equal(entry.returned, 25);
    assert.equal(entry.occurrences.length, 25);
    assert.deepEqual(entry.occurrences[0], {
      reference: "Genesis 1:1",
      book: "genesis",
      original: "בְּרֵאשִׁ֖ית בָּרָ֣א אֱלֹהִ֑ים",
      nas: "In the beginning God created",
      kjv: "In the beginning God created",
      int: "in the beginning created God",
    });
    assert.equal(entry.note, undefined);
    assert.ok(entry.help?.includes("offset 25"));
    assert.ok(!entry.help?.includes("biblehub "));
  });
});

describe("listOccurrences — pagination, book filtering, edge cases, and errors", () => {
  it("paginates with --limit and --offset and omits help when reaching the end of available occurrences", async () => {
    const recorded = createFixtureFetch({
      "/hebrew/strongs_7225.htm": { body: h7225Html },
    });

    const page2 = await listOccurrences("H7225", {
      fetch: recorded.fetch,
      env: testCache.env,
      limit: 25,
      offset: 25,
    });
    assert.equal(page2.returned, 25);
    assert.equal(page2.offset, 25);
    assert.equal(page2.limit, 25);
    assert.ok(page2.help?.includes("offset 50"));
    assert.ok(!page2.help?.includes("biblehub "));

    const lastPage = await listOccurrences("H7225", {
      fetch: recorded.fetch,
      env: testCache.env,
      limit: 25,
      offset: 50,
    });
    assert.equal(lastPage.returned, 1);
    assert.equal(lastPage.occurrences[0]?.reference, "Micah 1:13");
    assert.equal(lastPage.occurrences[0]?.book, "micah");
    assert.equal(lastPage.help, undefined);

    // Out-of-bounds offset returns definitive empty state
    const beyond = await listOccurrences("H7225", {
      fetch: recorded.fetch,
      env: testCache.env,
      limit: 25,
      offset: 100,
    });
    assert.equal(beyond.returned, 0);
    assert.deepEqual(beyond.occurrences, []);
    assert.ok(beyond.message?.includes("0 occurrences"));
    assert.ok(beyond.help?.includes("offset 0"));
    assert.ok(!beyond.help?.includes("biblehub "));
  });

  it("never suggests paginating past BibleHub's 300-row HTML cap on G3056", async () => {
    const recorded = createFixtureFetch({
      "/greek/strongs_3056.htm": { body: g3056Html },
    });

    const finalListedPage = await listOccurrences("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
      limit: 10,
      offset: 295,
    });
    assert.equal(finalListedPage.total_occurrences, 331);
    assert.equal(finalListedPage.available_occurrences, 300);
    assert.equal(finalListedPage.returned, 5);
    assert.equal(finalListedPage.occurrences[4]?.reference, "1 Peter 3:15");
    assert.equal(finalListedPage.occurrences[4]?.book, "1_peter");
    assert.equal(finalListedPage.help, undefined);
    assert.ok(finalListedPage.note?.includes("300"));
  });

  it("filters by book using the 66-book normalizer (aliases like 'jn' and '1 cor'), preserving multiple occurrences per verse", async () => {
    const recorded = createFixtureFetch({
      "/greek/strongs_3056.htm": { body: g3056Html },
    });

    const johnPage = await listOccurrences("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
      book: "jn",
      limit: 10,
      offset: 0,
    });
    assert.equal(johnPage.book, "john");
    assert.equal(johnPage.book_name, "John");
    assert.equal(johnPage.filtered_occurrences, 40);
    assert.equal(johnPage.total_occurrences, 331);
    assert.equal(johnPage.returned, 10);
    assert.ok(johnPage.occurrences.every((o) => o.book === "john"));
    // John 1:1 contains 3 occurrences of logos
    assert.deepEqual(
      johnPage.occurrences.slice(0, 3).map((o) => o.reference),
      ["John 1:1", "John 1:1", "John 1:1"],
    );
    assert.ok(johnPage.help?.includes("John"));
    assert.ok(johnPage.help?.includes("offset 10"));
    assert.ok(!johnPage.help?.includes("biblehub "));

    const firstCor = await listOccurrences("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
      book: "1 cor",
      limit: 10,
      offset: 0,
    });
    assert.equal(firstCor.book, "1_corinthians");
    assert.equal(firstCor.book_name, "1 Corinthians");
    assert.equal(firstCor.filtered_occurrences, 17);
    assert.equal(firstCor.returned, 10);
    assert.ok(firstCor.help?.includes("1 Corinthians"));
    assert.ok(firstCor.help?.includes("offset 10"));
    assert.ok(!firstCor.help?.includes("biblehub "));
  });

  it("returns a definitive empty state when --book matches 0 occurrences alongside total Bible-wide count", async () => {
    const recorded = createFixtureFetch({
      "/hebrew/strongs_7225.htm": { body: h7225Html },
    });

    const empty = await listOccurrences("H7225", {
      fetch: recorded.fetch,
      env: testCache.env,
      book: "ruth",
    });

    assert.equal(empty.book, "ruth");
    assert.equal(empty.book_name, "Ruth");
    assert.equal(empty.filtered_occurrences, 0);
    assert.equal(empty.total_occurrences, 51);
    assert.equal(empty.returned, 0);
    assert.deepEqual(empty.occurrences, []);
    assert.ok(empty.message?.includes("0 occurrences"));
    assert.ok(empty.message?.includes("Ruth"));
    assert.ok(empty.message?.includes("51"));
    assert.ok(empty.help?.includes("H7225"));
    assert.ok(!empty.help?.includes("biblehub "));
  });

  it("handles rows that legitimately omit KJV: or NAS: excerpts cleanly", async () => {
    const recorded = createFixtureFetch({
      "/greek/strongs_3056.htm": { body: g3056Html },
      "/hebrew/strongs_7225.htm": { body: h7225Html },
    });

    const matthew = await listOccurrences("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
      book: "matthew",
      limit: 50,
    });
    const matt15_6 = matthew.occurrences.find((o) => o.reference === "Matthew 15:6");
    assert.ok(matt15_6);
    assert.equal(matt15_6.kjv, undefined);
    assert.ok(matt15_6.nas?.includes("invalidated the word of God"));

    const mark = await listOccurrences("G3056", {
      fetch: recorded.fetch,
      env: testCache.env,
      book: "mark",
      limit: 50,
    });
    const mark5_36 = mark.occurrences.find((o) => o.reference === "Mark 5:36");
    assert.ok(mark5_36);
    assert.equal(mark5_36.nas, undefined);
    assert.ok(mark5_36.kjv?.includes("the word"));

    const deut = await listOccurrences("H7225", {
      fetch: recorded.fetch,
      env: testCache.env,
      book: "deut",
      limit: 20,
    });
    const deut26_10 = deut.occurrences.find((o) => o.reference === "Deuteronomy 26:10");
    assert.ok(deut26_10);
    assert.equal(deut26_10.kjv, undefined);
    assert.ok(deut26_10.nas?.includes("the first"));
  });

  it("maps homograph sub-entry Strong's Numbers (e.g. H7225a) to the base concordance URL with an explicit note", async () => {
    const recorded = createFixtureFetch({
      "/hebrew/strongs_7225.htm": { body: h7225Html },
    });

    const entry = await listOccurrences("H7225a", {
      fetch: recorded.fetch,
      env: testCache.env,
      limit: 5,
    });

    assert.deepEqual(recorded.requests, [
      "https://biblehub.com/hebrew/strongs_7225.htm",
    ]);
    assert.equal(entry.strongs, "H7225");
    assert.equal(entry.returned, 5);
    assert.ok(entry.note?.includes("H7225a"));
    assert.ok(entry.note?.includes("H7225"));
  });

  it("rejects invalid limit, offset, or unknown --book with consistent error codes and exit code 2 before any HTTP call", async () => {
    const recorded = createFixtureFetch({
      "/greek/strongs_3056.htm": { body: g3056Html },
    });

    await assert.rejects(
      () => listOccurrences("G3056", { fetch: recorded.fetch, env: testCache.env, limit: 0 }),
      (err: unknown) =>
        err instanceof BibleHubError &&
        err.code === "INVALID_ARGUMENT" &&
        err.exitCode === 2,
    );
    await assert.rejects(
      () => listOccurrences("G3056", { fetch: recorded.fetch, env: testCache.env, limit: -5 }),
      (err: unknown) =>
        err instanceof BibleHubError &&
        err.code === "INVALID_ARGUMENT" &&
        err.exitCode === 2,
    );
    await assert.rejects(
      () => listOccurrences("G3056", { fetch: recorded.fetch, env: testCache.env, offset: -1 }),
      (err: unknown) =>
        err instanceof BibleHubError &&
        err.code === "INVALID_ARGUMENT" &&
        err.exitCode === 2,
    );
    await assert.rejects(
      () => listOccurrences("G3056", { fetch: recorded.fetch, env: testCache.env, book: "NotABook" }),
      (err: unknown) =>
        err instanceof BibleHubError &&
        err.code === "INVALID_REFERENCE" &&
        err.exitCode === 2,
    );

    assert.equal(recorded.requests.length, 0);
  });

  it("throws STRONGS_NOT_FOUND (exit 1) on HTTP 404 and PARSE_ERROR (exit 1) on empty/malformed HTTP 200", async () => {
    const recorded404 = createFixtureFetch({});
    await assert.rejects(
      () => listOccurrences("G99999", { fetch: recorded404.fetch, env: testCache.env }),
      (err: unknown) =>
        err instanceof BibleHubError &&
        err.code === "STRONGS_NOT_FOUND" &&
        err.exitCode === 1,
    );

    const recordedMalformed = createFixtureFetch({
      "/greek/strongs_3056.htm": {
        body: '<html><body><div id="leftbox"><div class="padleft"><p>Footer only</p></div></div></body></html>',
      },
    });
    await assert.rejects(
      () => listOccurrences("G3056", { fetch: recordedMalformed.fetch, env: testCache.env }),
      (err: unknown) =>
        err instanceof BibleHubError &&
        err.code === "PARSE_ERROR" &&
        err.exitCode === 1,
    );
  });
});

describe("CLI `biblehub occurrences`", () => {
  it("outputs TOON by default and identical JSON with --json for `biblehub occurrences G3056`", async () => {
    const recorded = createFixtureFetch({
      "/greek/strongs_3056.htm": { body: g3056Html },
    });
    const ioToon = createRecorder();

    const codeToon = await runCli(["occurrences", "G3056"], {
      fetch: recorded.fetch,
      stdout: ioToon.stdout,
      stderr: ioToon.stderr,
      env: testCache.env,
    });

    assert.equal(codeToon, 0);
    assert.equal(ioToon.getStderr(), "");
    assert.equal(recorded.requests.length, 1);
    const decodedToon = decode(ioToon.getStdout()) as Record<string, unknown>;
    assert.equal(decodedToon.strongs, "G3056");
    assert.equal(decodedToon.total_occurrences, 331);
    assert.equal(decodedToon.available_occurrences, 300);
    assert.equal(decodedToon.returned, 25);
    assert.equal((decodedToon.occurrences as unknown[]).length, 25);

    const ioJson = createRecorder();
    const codeJson = await runCli(["occurrences", "G3056", "--json"], {
      fetch: recorded.fetch,
      stdout: ioJson.stdout,
      stderr: ioJson.stderr,
      env: testCache.env,
    });

    assert.equal(codeJson, 0);
    assert.equal(ioJson.getStderr(), "");
    // Served from cache on second invocation
    assert.equal(recorded.requests.length, 1);
    const parsedJson = JSON.parse(ioJson.getStdout()) as Record<string, unknown>;
    assert.deepEqual(parsedJson, decodedToon);
  });

  it("supports --limit, --offset, --book, and definitive empty states (exit 0)", async () => {
    const recorded = createFixtureFetch({
      "/greek/strongs_3056.htm": { body: g3056Html },
      "/hebrew/strongs_7225.htm": { body: h7225Html },
    });

    const ioFiltered = createRecorder();
    const codeFiltered = await runCli(
      ["occurrences", "G3056", "--book", "1 cor", "--limit", "5", "--offset", "5", "--json"],
      {
        fetch: recorded.fetch,
        stdout: ioFiltered.stdout,
        stderr: ioFiltered.stderr,
        env: testCache.env,
      },
    );
    assert.equal(codeFiltered, 0);
    assert.equal(ioFiltered.getStderr(), "");
    const filtered = JSON.parse(ioFiltered.getStdout()) as Record<string, unknown>;
    assert.equal(filtered.book, "1_corinthians");
    assert.equal(filtered.filtered_occurrences, 17);
    assert.equal(filtered.offset, 5);
    assert.equal(filtered.limit, 5);
    assert.equal(filtered.returned, 5);
    assert.ok(String(filtered.help).includes('biblehub occurrences G3056 --book "1 Corinthians" --offset 10'));

    const ioEmpty = createRecorder();
    const codeEmpty = await runCli(["occurrences", "H7225", "--book", "ruth"], {
      fetch: recorded.fetch,
      stdout: ioEmpty.stdout,
      stderr: ioEmpty.stderr,
      env: testCache.env,
    });
    assert.equal(codeEmpty, 0);
    assert.equal(ioEmpty.getStderr(), "");
    const empty = decode(ioEmpty.getStdout()) as Record<string, unknown>;
    assert.equal(empty.filtered_occurrences, 0);
    assert.equal(empty.total_occurrences, 51);
    assert.equal(empty.returned, 0);
    assert.ok(String(empty.message).includes("0 occurrences"));
    assert.ok(String(empty.message).includes("51"));
    assert.ok(String(empty.help).includes("biblehub occurrences H7225"));
  });

  it("bypasses cache and updates cached HTML when --refresh is passed", async () => {
    let calls = 0;
    const htmlV1 = h7225Html;
    const htmlV2 = h7225Html.replace("In the beginning", "At the very beginning");
    const fetch: typeof globalThis.fetch = async () => {
      calls += 1;
      return new Response(calls === 1 ? htmlV1 : htmlV2, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    };

    const io1 = createRecorder();
    assert.equal(
      await runCli(["occurrences", "H7225", "--limit", "1", "--json"], {
        fetch,
        stdout: io1.stdout,
        stderr: io1.stderr,
        env: testCache.env,
      }),
      0,
    );
    assert.equal(calls, 1);

    const io2 = createRecorder();
    assert.equal(
      await runCli(["occurrences", "H7225", "--limit", "1", "--refresh", "--json"], {
        fetch,
        stdout: io2.stdout,
        stderr: io2.stderr,
        env: testCache.env,
      }),
      0,
    );
    assert.equal(calls, 2);
    const refreshed = JSON.parse(io2.getStdout()) as {
      occurrences: Array<{ nas?: string }>;
    };
    assert.ok(refreshed.occurrences[0]?.nas?.includes("At the very beginning"));

    // Subsequent call without --refresh should see updated cache with zero fetches
    const io3 = createRecorder();
    assert.equal(
      await runCli(["occurrences", "H7225", "--limit", "1", "--json"], {
        fetch,
        stdout: io3.stdout,
        stderr: io3.stderr,
        env: testCache.env,
      }),
      0,
    );
    assert.equal(calls, 2);
    const cachedAfterRefresh = JSON.parse(io3.getStdout()) as {
      occurrences: Array<{ nas?: string }>;
    };
    assert.ok(cachedAfterRefresh.occurrences[0]?.nas?.includes("At the very beginning"));
  });

  it("supports --help and rejects unknown flags and invalid arguments with exit code 2 and zero HTTP calls", async () => {
    const recorded = createFixtureFetch({
      "/greek/strongs_3056.htm": { body: g3056Html },
    });

    const ioHelp = createRecorder();
    const codeHelp = await runCli(["occurrences", "--help"], {
      fetch: recorded.fetch,
      stdout: ioHelp.stdout,
      stderr: ioHelp.stderr,
      env: testCache.env,
    });
    assert.equal(codeHelp, 0);
    assert.equal(ioHelp.getStderr(), "");
    const helpPayload = decode(ioHelp.getStdout()) as Record<string, unknown>;
    assert.equal(helpPayload.command, "biblehub occurrences");
    assert.ok(Array.isArray(helpPayload.flags));
    assert.ok(Array.isArray(helpPayload.examples));

    const ioBogus = createRecorder();
    const codeBogus = await runCli(["occurrences", "G3056", "--bogus"], {
      fetch: recorded.fetch,
      stdout: ioBogus.stdout,
      stderr: ioBogus.stderr,
      env: testCache.env,
    });
    assert.equal(codeBogus, 2);
    assert.equal(ioBogus.getStderr(), "");
    const bogusPayload = decode(ioBogus.getStdout()) as Record<string, unknown>;
    assert.ok(String(bogusPayload.error).includes("--bogus"));
    assert.ok(String(bogusPayload.help).includes("--limit"));
    assert.ok(String(bogusPayload.help).includes("--offset"));
    assert.ok(String(bogusPayload.help).includes("--book"));
    assert.ok(String(bogusPayload.help).includes("--refresh"));

    for (const badNumericArgs of [
      ["occurrences", "G3056", "--limit", "0", "--json"],
      ["occurrences", "G3056", "--limit", "-5", "--json"],
      ["occurrences", "G3056", "--limit", "abc", "--json"],
      ["occurrences", "G3056", "--limit=1.5", "--json"],
      ["occurrences", "G3056", "--offset", "-1", "--json"],
      ["occurrences", "G3056", "--offset=-1", "--json"],
      ["occurrences", "G3056", "--offset", "xyz", "--json"],
    ]) {
      const ioBad = createRecorder();
      const code = await runCli(badNumericArgs, {
        fetch: recorded.fetch,
        stdout: ioBad.stdout,
        stderr: ioBad.stderr,
        env: testCache.env,
      });
      assert.equal(code, 2, `Expected exit 2 for args: ${badNumericArgs.join(" ")}`);
      assert.equal(ioBad.getStderr(), "");
      const payload = JSON.parse(ioBad.getStdout()) as Record<string, unknown>;
      assert.equal(
        payload.code,
        "INVALID_ARGUMENT",
        `Expected INVALID_ARGUMENT for args: ${badNumericArgs.join(" ")}, got: ${JSON.stringify(payload)}`,
      );
      assert.equal(typeof payload.error, "string");
      assert.ok(
        !String(payload.error).includes("missing value"),
        `Should validate negative number instead of treating it as missing flag value: ${String(payload.error)}`,
      );
      assert.equal(typeof payload.help, "string");
    }

    for (const badArgs of [
      ["occurrences"],
      ["occurrences", "G3056", "extra"],
      ["occurrences", "NOTSTRONGS"],
      ["occurrences", "G3056", "--book", "NotABook"],
    ]) {
      const ioBad = createRecorder();
      const code = await runCli(badArgs, {
        fetch: recorded.fetch,
        stdout: ioBad.stdout,
        stderr: ioBad.stderr,
        env: testCache.env,
      });
      assert.equal(code, 2, `Expected exit 2 for args: ${badArgs.join(" ")}`);
      assert.equal(ioBad.getStderr(), "");
      const payload = decode(ioBad.getStdout()) as Record<string, unknown>;
      assert.equal(typeof payload.error, "string");
      assert.equal(typeof payload.help, "string");
    }

    assert.equal(recorded.requests.length, 0);
  });
});
