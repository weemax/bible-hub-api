import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import { createBibleHubMcpServer } from "../src/mcp/index.js";
import type {
  BibleHubMcpServerOptions,
  McpErrorPayload,
} from "../src/mcp/index.js";
import type {
  ConcordanceEntry,
  FetchLike,
  LexiconEntry,
  ParallelPassage,
  Passage,
  PassageAnalysis,
} from "../src/core/types.js";
import {
  createFixtureFetch,
  createTempCacheDir,
  findRepoRoot,
  loadFixtureHtml,
} from "./helpers/fixtures.js";

const repoRoot = findRepoRoot(import.meta.dirname);
const binPath = resolve(repoRoot, "bin", "biblehub.js");

const john1BsbHtml = loadFixtureHtml("bsb/john/1.htm");
const john1EsvHtml = loadFixtureHtml("esv/john/1.htm");
const john1v1ParallelHtml = loadFixtureHtml("john/1-1.htm");
const john1v1InterlinearHtml = loadFixtureHtml("interlinear/john/1-1.htm");
const john1v1TextHtml = loadFixtureHtml("text/john/1-1.htm");
const john1v1LexiconHtml = loadFixtureHtml("lexicon/john/1-1.htm");
const genesis1v1InterlinearHtml = loadFixtureHtml("interlinear/genesis/1-1.htm");
const genesis1v1TextsHtml = loadFixtureHtml("texts/genesis/1-1.htm");
const greek3056Html = loadFixtureHtml("greek/3056.htm");
const greek3056ConcordanceHtml = loadFixtureHtml("greek/strongs_3056.htm");
const hebrew1254aHtml = loadFixtureHtml("hebrew/1254a.htm");

let testCache: ReturnType<typeof createTempCacheDir>;

beforeEach(() => {
  testCache = createTempCacheDir();
});

afterEach(() => {
  testCache.cleanup();
});

async function connectTestMcp(options: BibleHubMcpServerOptions) {
  const server = createBibleHubMcpServer(options);
  const client = new Client({ name: "biblehub-test-client", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  return {
    server,
    client,
    close: async () => {
      await Promise.all([client.close(), server.close()]);
    },
  };
}

describe("MCP server — tool registration and schemas", () => {
  it("registers the four core BibleHub tools with clean input schemas and read-only annotations", async () => {
    const recorded = createFixtureFetch({});
    const { client, close } = await connectTestMcp({
      fetch: recorded.fetch,
      cacheDir: testCache.dir,
    });

    try {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name).sort();
      assert.deepEqual(names, [
        "analyze_verse",
        "define_strongs",
        "list_occurrences",
        "read_passage",
      ]);

      const byName = new Map(tools.map((t) => [t.name, t]));

      const readTool = byName.get("read_passage")!;
      assert.equal(readTool.annotations?.readOnlyHint, true);
      assert.deepEqual(readTool.inputSchema.required, ["passage"]);
      assert.deepEqual(
        Object.keys(readTool.inputSchema.properties ?? {}).sort(),
        ["parallel", "passage", "refresh", "translation"],
      );

      const analyzeTool = byName.get("analyze_verse")!;
      assert.equal(analyzeTool.annotations?.readOnlyHint, true);
      assert.deepEqual(analyzeTool.inputSchema.required, ["passage"]);
      assert.deepEqual(
        Object.keys(analyzeTool.inputSchema.properties ?? {}).sort(),
        ["define", "full", "include", "passage", "refresh", "word"],
      );

      const defineTool = byName.get("define_strongs")!;
      assert.equal(defineTool.annotations?.readOnlyHint, true);
      assert.deepEqual(defineTool.inputSchema.required, ["strongs"]);
      assert.deepEqual(
        Object.keys(defineTool.inputSchema.properties ?? {}).sort(),
        ["full", "refresh", "section", "strongs"],
      );

      const occurrencesTool = byName.get("list_occurrences")!;
      assert.equal(occurrencesTool.annotations?.readOnlyHint, true);
      assert.deepEqual(occurrencesTool.inputSchema.required, ["strongs"]);
      assert.deepEqual(
        Object.keys(occurrencesTool.inputSchema.properties ?? {}).sort(),
        ["book", "limit", "offset", "refresh", "strongs"],
      );
    } finally {
      await close();
    }
  });
});

function getSingleTextContent(
  result: Awaited<ReturnType<Client["callTool"]>>,
): string {
  assert.ok(Array.isArray(result.content), "Expected content array");
  assert.equal(result.content.length, 1);
  const block = result.content[0]!;
  assert.equal(block.type, "text");
  return (block as { type: "text"; text: string }).text;
}

describe("MCP server — read_passage tool", () => {
  it("reads a verse range in default BSB, returns matching TOON and structuredContent, serves 2nd call from cache, and supports refresh", async () => {
    let serveUpdated = false;
    const requests: string[] = [];
    const { client, close } = await connectTestMcp({
      fetch: async (input) => {
        const urlStr = typeof input === "string" ? input : input.toString();
        requests.push(urlStr);
        const pathname = new URL(urlStr).pathname;
        if (pathname === "/bsb/john/1.htm") {
          const body = serveUpdated
            ? john1BsbHtml.replace("In the beginning was the Word", "REFRESHED In the beginning was the Word")
            : john1BsbHtml;
          return new Response(body, {
            status: 200,
            headers: { "content-type": "text/html; charset=utf-8" },
          });
        }
        if (pathname === "/esv/john/1.htm") {
          return new Response(john1EsvHtml, {
            status: 200,
            headers: { "content-type": "text/html; charset=utf-8" },
          });
        }
        return new Response("Not Found", { status: 404 });
      },
      cacheDir: testCache.dir,
    });

    try {
      const first = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 1:1-5" },
      });
      assert.notEqual(first.isError, true);
      assert.equal(requests.length, 1);

      const structured = first.structuredContent as unknown as Passage;
      const decoded = decode(getSingleTextContent(first)) as unknown as Passage;
      assert.deepEqual(decoded, structured);
      assert.equal(structured.passage, "John 1:1-5");
      assert.equal(structured.translation, "BSB");
      assert.equal(structured.verses.length, 5);
      assert.ok(structured.verses[0]!.text.includes("In the beginning was the Word"));

      // Second call (different verse in same chapter) hits permanent disk cache with 0 fetches
      const second = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 1:14" },
      });
      assert.notEqual(second.isError, true);
      assert.equal(requests.length, 1);
      const secondStructured = second.structuredContent as unknown as Passage;
      assert.equal(secondStructured.passage, "John 1:14");
      assert.equal(secondStructured.verses.length, 1);

      // Explicit translation selection
      const esv = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 1:1", translation: "esv" },
      });
      assert.notEqual(esv.isError, true);
      assert.equal(requests.length, 2);
      const esvStructured = esv.structuredContent as unknown as Passage;
      assert.equal(esvStructured.translation, "ESV");
      assert.equal(esvStructured.verses.length, 1);

      // refresh: true bypasses cache and updates cached HTML
      serveUpdated = true;
      const refreshed = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 1:1", refresh: true },
      });
      assert.notEqual(refreshed.isError, true);
      assert.equal(requests.length, 3);
      const refreshedStructured = refreshed.structuredContent as unknown as Passage;
      assert.ok(refreshedStructured.verses[0]!.text.includes("REFRESHED"));
    } finally {
      await close();
    }
  });

  it("compares a single verse across translations when parallel=true", async () => {
    const recorded = createFixtureFetch({
      "/john/1-1.htm": { body: john1v1ParallelHtml },
    });
    const { client, close } = await connectTestMcp({
      fetch: recorded.fetch,
      cacheDir: testCache.dir,
    });

    try {
      const result = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 1:1", parallel: true },
      });
      assert.notEqual(result.isError, true);
      assert.equal(recorded.requests.length, 1);

      const structured = result.structuredContent as unknown as ParallelPassage;
      const decoded = decode(getSingleTextContent(result)) as unknown as ParallelPassage;
      assert.deepEqual(decoded, structured);
      assert.equal(structured.passage, "John 1:1");
      assert.ok(structured.count > 10);
      assert.ok(structured.translations.some((t) => t.slug === "bsb"));
    } finally {
      await close();
    }
  });
});

describe("MCP server — analyze_verse tool", () => {
  it("analyzes NT Greek and OT Hebrew verses, supports include views, and serves repeat calls from cache", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1v1InterlinearHtml },
      "/text/john/1-1.htm": { body: john1v1TextHtml },
      "/lexicon/john/1-1.htm": { body: john1v1LexiconHtml },
      "/interlinear/genesis/1-1.htm": { body: genesis1v1InterlinearHtml },
      "/texts/genesis/1-1.htm": { body: genesis1v1TextsHtml },
    });
    const { client, close } = await connectTestMcp({
      fetch: recorded.fetch,
      cacheDir: testCache.dir,
    });

    try {
      const basic = await client.callTool({
        name: "analyze_verse",
        arguments: { passage: "John 1:1" },
      });
      assert.notEqual(basic.isError, true);
      assert.equal(recorded.requests.length, 1);

      const basicData = basic.structuredContent as unknown as PassageAnalysis;
      assert.deepEqual(decode(getSingleTextContent(basic)), basicData);
      assert.equal(basicData.passage, "John 1:1");
      assert.equal(basicData.verses.length, 1);
      assert.equal(basicData.verses[0]!.language, "greek");
      assert.ok(basicData.verses[0]!.tokens.length > 10);
      assert.equal(basicData.verses[0]!.text, undefined);
      assert.equal(basicData.verses[0]!.lexicon, undefined);

      // Include both views via array (interlinear served from cache -> only 2 new fetches)
      const enriched = await client.callTool({
        name: "analyze_verse",
        arguments: {
          passage: "John 1:1",
          include: ["text", "lexicon"],
        },
      });
      assert.notEqual(enriched.isError, true);
      assert.equal(recorded.requests.length, 3);

      const enrichedData = enriched.structuredContent as unknown as PassageAnalysis;
      assert.deepEqual(decode(getSingleTextContent(enriched)), enrichedData);
      assert.ok((enrichedData.verses[0]!.text?.length ?? 0) >= 3);
      assert.ok((enrichedData.verses[0]!.lexicon?.nasb.length ?? 0) >= 5);

      // Comma-separated string include works too and hits cache (0 new fetches)
      const cached = await client.callTool({
        name: "analyze_verse",
        arguments: {
          passage: "John 1:1",
          include: "text,lexicon",
        },
      });
      assert.notEqual(cached.isError, true);
      assert.equal(recorded.requests.length, 3);

      // OT Hebrew with critical text editions
      const ot = await client.callTool({
        name: "analyze_verse",
        arguments: {
          passage: "Genesis 1:1",
          include: ["text"],
        },
      });
      assert.notEqual(ot.isError, true);
      const otData = ot.structuredContent as unknown as PassageAnalysis;
      assert.equal(otData.verses[0]!.language, "hebrew");
      assert.ok((otData.verses[0]!.text?.length ?? 0) >= 2);
    } finally {
      await close();
    }
  });

  it("supports word filtering with deduplicated define=true and definitive empty state", async () => {
    const recorded = createFixtureFetch({
      "/interlinear/john/1-1.htm": { body: john1v1InterlinearHtml },
      "/greek/3056.htm": { body: greek3056Html },
    });
    const { client, close } = await connectTestMcp({
      fetch: recorded.fetch,
      cacheDir: testCache.dir,
    });

    try {
      const result = await client.callTool({
        name: "analyze_verse",
        arguments: {
          passage: "John 1:1",
          word: "Word",
          define: true,
        },
      });
      assert.notEqual(result.isError, true);
      const data = result.structuredContent as unknown as PassageAnalysis;
      assert.deepEqual(decode(getSingleTextContent(result)), data);
      assert.equal(data.matched_tokens, 3);
      assert.equal(data.verses[0]!.tokens.length, 3);
      assert.equal(data.definitions?.length, 1);
      assert.equal(data.definitions?.[0]!.strongs, "G3056");
      assert.equal(data.definitions?.[0]!.lexicon?.truncated, true);
      assert.equal(
        recorded.requests.filter((u) => u.includes("/greek/3056.htm")).length,
        1,
      );

      // Zero-match empty state
      const empty = await client.callTool({
        name: "analyze_verse",
        arguments: {
          passage: "John 1:1",
          word: "grace",
        },
      });
      assert.notEqual(empty.isError, true);
      const emptyData = empty.structuredContent as unknown as PassageAnalysis;
      assert.equal(emptyData.matched_tokens, 0);
      assert.ok(emptyData.message?.includes("0 tokens matched"));
      assert.ok((emptyData.available_words?.length ?? 0) > 0);
    } finally {
      await close();
    }
  });

  it("caps ranges at 10 verses by default and returns all verses when full=true", async () => {
    const routes: Record<string, { body: string }> = {};
    for (let v = 1; v <= 11; v++) {
      routes[`/interlinear/john/1-${v}.htm`] = { body: john1v1InterlinearHtml };
    }
    const recorded = createFixtureFetch(routes);
    const { client, close } = await connectTestMcp({
      fetch: recorded.fetch,
      cacheDir: testCache.dir,
    });

    try {
      const capped = await client.callTool({
        name: "analyze_verse",
        arguments: { passage: "John 1:1-11" },
      });
      assert.notEqual(capped.isError, true);
      const cappedData = capped.structuredContent as unknown as PassageAnalysis;
      assert.equal(cappedData.total_verses, 11);
      assert.equal(cappedData.verses_returned, 10);
      assert.equal(cappedData.truncated, true);
      assert.ok(cappedData.help?.includes("analyze_verse"));
      assert.ok(cappedData.help?.includes("full: true"));
      assert.ok(!cappedData.help?.includes("biblehub "));

      const full = await client.callTool({
        name: "analyze_verse",
        arguments: { passage: "John 1:1-11", full: true },
      });
      assert.notEqual(full.isError, true);
      const fullData = full.structuredContent as unknown as PassageAnalysis;
      assert.equal(fullData.total_verses, 11);
      assert.equal(fullData.verses_returned, 11);
      assert.equal(fullData.truncated, undefined);
    } finally {
      await close();
    }
  });
});

describe("MCP server — define_strongs tool", () => {
  it("applies default lexicon truncation, supports section and full overrides, caches permanently, and handles homograph H1254a", async () => {
    const recorded = createFixtureFetch({
      "/greek/3056.htm": { body: greek3056Html },
      "/hebrew/1254a.htm": { body: hebrew1254aHtml },
    });
    const { client, close } = await connectTestMcp({
      fetch: recorded.fetch,
      cacheDir: testCache.dir,
    });

    try {
      const def = await client.callTool({
        name: "define_strongs",
        arguments: { strongs: "g3056" },
      });
      assert.notEqual(def.isError, true);
      assert.equal(recorded.requests.length, 1);

      const defData = def.structuredContent as unknown as LexiconEntry;
      assert.deepEqual(decode(getSingleTextContent(def)), defData);
      assert.equal(defData.strongs, "G3056");
      assert.equal(defData.language, "greek");
      assert.ok(defData.summary?.transliteration);
      assert.ok(defData.strongs_concordance);
      assert.ok(defData.helps_word_studies);
      assert.ok((defData.nas_concordance?.translations.length ?? 0) > 0);
      assert.equal(defData.lexicon?.truncated, true);
      assert.ok((defData.lexicon?.total_chars ?? 0) > 1000);
      assert.equal(defData.topical_lexicon?.truncated, true);
      assert.ok((defData.help?.length ?? 0) > 0);
      assert.ok(defData.help?.some((h) => h.includes("define_strongs") && h.includes("full: true")));
      assert.ok(defData.help?.every((h) => !h.includes("biblehub ")));

      // Specific section returns untruncated content and serves from cache (0 new fetches)
      const sectionOnly = await client.callTool({
        name: "define_strongs",
        arguments: { strongs: "G3056", section: "lexicon" },
      });
      assert.notEqual(sectionOnly.isError, true);
      assert.equal(recorded.requests.length, 1);
      const sectionData = sectionOnly.structuredContent as unknown as LexiconEntry;
      assert.equal(sectionData.summary, undefined);
      assert.equal(sectionData.lexicon?.truncated, undefined);
      assert.equal(sectionData.lexicon?.text.length, sectionData.lexicon?.total_chars);

      // Array section form
      const multiSection = await client.callTool({
        name: "define_strongs",
        arguments: { strongs: "G3056", section: ["summary", "nas"] },
      });
      assert.notEqual(multiSection.isError, true);
      const multiData = multiSection.structuredContent as unknown as LexiconEntry;
      assert.ok(multiData.summary);
      assert.ok(multiData.nas_concordance);
      assert.equal(multiData.lexicon, undefined);

      // full=true returns complete untruncated entry
      const full = await client.callTool({
        name: "define_strongs",
        arguments: { strongs: "G3056", full: true },
      });
      assert.notEqual(full.isError, true);
      const fullData = full.structuredContent as unknown as LexiconEntry;
      assert.equal(fullData.lexicon?.truncated, undefined);
      assert.equal(fullData.lexicon?.text.length, fullData.lexicon?.total_chars);
      assert.equal(fullData.topical_lexicon?.truncated, undefined);

      // Homograph sub-entry H1254a includes base_entry pointer and actionable hint
      const homograph = await client.callTool({
        name: "define_strongs",
        arguments: { strongs: "H1254a" },
      });
      assert.notEqual(homograph.isError, true);
      const homographData = homograph.structuredContent as unknown as LexiconEntry;
      assert.deepEqual(decode(getSingleTextContent(homograph)), homographData);
      assert.equal(homographData.strongs, "H1254a");
      assert.equal(homographData.base_entry, "H1254");
      assert.ok(homographData.help?.some((h) => h.includes("define_strongs") && h.includes("H1254")));
      assert.ok(homographData.help?.every((h) => !h.includes("biblehub ")));
    } finally {
      await close();
    }
  });
});

describe("MCP server — list_occurrences tool", () => {
  it("lists paginated Concordance Entry occurrences, filters by book, serves from cache, and returns definitive empty states", async () => {
    const recorded = createFixtureFetch({
      "/greek/strongs_3056.htm": { body: greek3056ConcordanceHtml },
    });
    const { client, close } = await connectTestMcp({
      fetch: recorded.fetch,
      cacheDir: testCache.dir,
    });

    try {
      const page1 = await client.callTool({
        name: "list_occurrences",
        arguments: { strongs: "G3056" },
      });
      assert.notEqual(page1.isError, true);
      assert.equal(recorded.requests.length, 1);

      const page1Data = page1.structuredContent as unknown as ConcordanceEntry;
      assert.deepEqual(decode(getSingleTextContent(page1)), page1Data);
      assert.equal(page1Data.strongs, "G3056");
      assert.equal(page1Data.total_occurrences, 331);
      assert.equal(page1Data.limit, 25);
      assert.equal(page1Data.offset, 0);
      assert.equal(page1Data.returned, 25);
      assert.equal(page1Data.occurrences.length, 25);
      assert.ok(page1Data.help?.includes("list_occurrences"));
      assert.ok(page1Data.help?.includes("offset: 25"));
      assert.ok(!page1Data.help?.includes("biblehub "));
      assert.ok(!page1Data.help?.includes("--offset"));

      // Paginated slice hits cache (0 new fetches)
      const slice = await client.callTool({
        name: "list_occurrences",
        arguments: { strongs: "G3056", limit: 5, offset: 5 },
      });
      assert.notEqual(slice.isError, true);
      assert.equal(recorded.requests.length, 1);
      const sliceData = slice.structuredContent as unknown as ConcordanceEntry;
      assert.equal(sliceData.returned, 5);
      assert.equal(sliceData.offset, 5);
      assert.deepEqual(
        sliceData.occurrences,
        page1Data.occurrences.slice(5, 10),
      );

      // Book filter
      const johnOnly = await client.callTool({
        name: "list_occurrences",
        arguments: { strongs: "G3056", book: "john", limit: 10 },
      });
      assert.notEqual(johnOnly.isError, true);
      const johnData = johnOnly.structuredContent as unknown as ConcordanceEntry;
      assert.equal(johnData.book, "john");
      assert.equal(johnData.book_name, "John");
      assert.ok((johnData.filtered_occurrences ?? 0) > 10);
      assert.equal(johnData.returned, 10);
      assert.ok(johnData.occurrences.every((o) => o.book === "john"));

      // Definitive empty state when book filter matches 0 occurrences
      const empty = await client.callTool({
        name: "list_occurrences",
        arguments: { strongs: "G3056", book: "genesis" },
      });
      assert.notEqual(empty.isError, true);
      const emptyData = empty.structuredContent as unknown as ConcordanceEntry;
      assert.deepEqual(decode(getSingleTextContent(empty)), emptyData);
      assert.equal(emptyData.returned, 0);
      assert.equal(emptyData.total_occurrences, 331);
      assert.ok(emptyData.message?.includes("0 occurrences"));
    } finally {
      await close();
    }
  });
});

function assertStructuredMcpError(
  result: Awaited<ReturnType<Client["callTool"]>>,
  expectedCode: string,
): McpErrorPayload {
  assert.equal(result.isError, true, `Expected isError=true for ${expectedCode}`);
  const text = getSingleTextContent(result);
  assert.ok(
    !text.includes("\n    at "),
    `MCP error text must not leak stack traces: ${text}`,
  );
  const structured = result.structuredContent as unknown as McpErrorPayload;
  assert.ok(structured && typeof structured === "object" && structured.error);
  assert.deepEqual(decode(text), structured);
  assert.equal(structured.error.code, expectedCode);
  assert.equal(typeof structured.error.message, "string");
  assert.ok(structured.error.message.length > 0);
  return structured;
}

describe("MCP server — structured error handling and server resilience", () => {
  it("returns structured TOON + structuredContent errors for invalid inputs and upstream failures without crashing the server", async () => {
    const recorded = createFixtureFetch({
      "/bsb/john/1.htm": { body: john1BsbHtml },
      "/bsb/john/3.htm": { status: 500, body: "Internal Server Error" },
    });
    let stderrOutput = "";

    const { client, close } = await connectTestMcp({
      fetch: recorded.fetch,
      cacheDir: testCache.dir,
      retryBaseDelayMs: 0,
      stderr: (chunk) => {
        stderrOutput += chunk;
      },
    });

    try {
      // Invalid reference
      const badRef = await client.callTool({
        name: "read_passage",
        arguments: { passage: "NotABook 1" },
      });
      const badRefPayload = assertStructuredMcpError(badRef, "INVALID_REFERENCE");
      assert.equal(typeof badRefPayload.error.help, "string");

      // Cross-chapter range
      const crossChapter = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 1:50-2:5" },
      });
      const crossPayload = assertStructuredMcpError(crossChapter, "CROSS_CHAPTER_UNSUPPORTED");
      assert.ok(!crossPayload.error.help?.includes("biblehub "));

      // Unknown translation
      const badTrans = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 1:1", translation: "NOPE" },
      });
      const badTransPayload = assertStructuredMcpError(badTrans, "UNKNOWN_TRANSLATION");
      assert.ok(!badTransPayload.error.help?.includes("biblehub "));

      // Parallel with range
      const parallelRange = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 1:1-3", parallel: true },
      });
      assertStructuredMcpError(parallelRange, "INVALID_REFERENCE");

      // Parallel + translation conflict
      const parallelConflict = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 1:1", parallel: true, translation: "esv" },
      });
      assertStructuredMcpError(parallelConflict, "INVALID_ARGUMENT");

      // define without word on analyze_verse
      const defineWithoutWord = await client.callTool({
        name: "analyze_verse",
        arguments: { passage: "John 1:1", define: true },
      });
      assertStructuredMcpError(defineWithoutWord, "INVALID_ARGUMENT");

      // Invalid Strong's Number
      const badStrongs = await client.callTool({
        name: "define_strongs",
        arguments: { strongs: "X999" },
      });
      assertStructuredMcpError(badStrongs, "INVALID_STRONGS");

      // Upstream 404 on passage
      const notFoundPassage = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 2" },
      });
      assertStructuredMcpError(notFoundPassage, "PASSAGE_NOT_FOUND");

      // Upstream 404 on Strong's
      const notFoundStrongs = await client.callTool({
        name: "define_strongs",
        arguments: { strongs: "G9999" },
      });
      assertStructuredMcpError(notFoundStrongs, "STRONGS_NOT_FOUND");

      // Upstream 500
      const serverErr = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 3" },
      });
      assertStructuredMcpError(serverErr, "UPSTREAM_ERROR");

      // Expected domain errors never pollute stderr
      assert.equal(stderrOutput, "");

      // Server remains alive and serves a valid request cleanly afterwards
      const recovery = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 1:1" },
      });
      assert.notEqual(recovery.isError, true);
      const recoveryData = recovery.structuredContent as unknown as Passage;
      assert.equal(recoveryData.passage, "John 1:1");
      assert.equal(recoveryData.verses.length, 1);
    } finally {
      await close();
    }
  });

  it("handles unexpected internal errors safely without leaking stack traces or crashing the server", async () => {
    let shouldExplode = true;
    const flakyFetch: FetchLike = async () => {
      if (shouldExplode) {
        return {
          ok: true,
          status: 200,
          text: async () => {
            throw new Error("secret stream explosion");
          },
        } as unknown as Response;
      }
      return new Response(john1BsbHtml, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    };

    let stderrOutput = "";
    const { client, close } = await connectTestMcp({
      fetch: flakyFetch,
      cacheDir: testCache.dir,
      stderr: (chunk) => {
        stderrOutput += chunk;
      },
    });

    try {
      const failed = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 1:1" },
      });
      const payload = assertStructuredMcpError(failed, "INTERNAL_ERROR");
      const rawText = getSingleTextContent(failed);
      assert.ok(!rawText.includes("secret stream explosion"));
      assert.ok(!payload.error.message.includes("secret stream explosion"));
      assert.ok(stderrOutput.includes("secret stream explosion"));

      // Server stays alive for subsequent calls
      shouldExplode = false;
      const recovered = await client.callTool({
        name: "read_passage",
        arguments: { passage: "John 1:1" },
      });
      assert.notEqual(recovered.isError, true);
      const data = recovered.structuredContent as unknown as Passage;
      assert.equal(data.passage, "John 1:1");
    } finally {
      await close();
    }
  });
});

function createCliRecorder() {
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

describe("CLI wiring for `biblehub mcp` and real stdio transport", () => {
  it("documents `mcp` in top-level `--help` and serves concise `biblehub mcp --help`", async () => {
    const topIo = createCliRecorder();
    const topCode = await runCli(["--help"], {
      stdout: topIo.stdout,
      stderr: topIo.stderr,
    });
    assert.equal(topCode, 0);
    assert.equal(topIo.getStderr(), "");
    const topHelp = decode(topIo.getStdout()) as {
      commands: Array<{ name: string }>;
    };
    assert.ok(topHelp.commands.some((c) => c.name === "mcp"));

    const mcpIo = createCliRecorder();
    const mcpCode = await runCli(["mcp", "--help"], {
      stdout: mcpIo.stdout,
      stderr: mcpIo.stderr,
    });
    assert.equal(mcpCode, 0);
    assert.equal(mcpIo.getStderr(), "");
    const mcpHelp = decode(mcpIo.getStdout()) as Record<string, unknown>;
    assert.equal(mcpHelp.command, "biblehub mcp");
    assert.equal(mcpHelp.usage, "biblehub mcp");
    assert.ok(Array.isArray(mcpHelp.examples));
  });

  it("rejects unknown flags and unexpected positional arguments on `biblehub mcp` with exit code 2", async () => {
    const flagIo = createCliRecorder();
    const flagCode = await runCli(["mcp", "--foo"], {
      stdout: flagIo.stdout,
      stderr: flagIo.stderr,
    });
    assert.equal(flagCode, 2);
    assert.equal(flagIo.getStderr(), "");
    const flagErr = decode(flagIo.getStdout()) as Record<string, unknown>;
    assert.ok(String(flagErr.error).includes("--foo"));
    assert.ok(String(flagErr.help).includes("--help"));

    const argIo = createCliRecorder();
    const argCode = await runCli(["mcp", "extra"], {
      stdout: argIo.stdout,
      stderr: argIo.stderr,
    });
    assert.equal(argCode, 2);
    assert.equal(argIo.getStderr(), "");
    const argErr = decode(argIo.getStdout()) as Record<string, unknown>;
    assert.ok(String(argErr.error).includes("extra"));
  });

  it("starts a clean stdio MCP server via `bin/biblehub.js mcp` with pure JSON-RPC on stdout", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [binPath, "mcp"],
      env: {
        ...process.env,
        BIBLEHUB_CACHE_DIR: testCache.dir,
      },
      stderr: "pipe",
    });
    const client = new Client({
      name: "biblehub-stdio-test-client",
      version: "1.0.0",
    });

    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      assert.deepEqual(
        tools.map((t) => t.name).sort(),
        ["analyze_verse", "define_strongs", "list_occurrences", "read_passage"],
      );

      // Verify validation error round-trips cleanly over real stdio with zero server crash
      const errResult = await client.callTool({
        name: "read_passage",
        arguments: { passage: "NotABook 1" },
      });
      assertStructuredMcpError(errResult, "INVALID_REFERENCE");
    } finally {
      await client.close();
    }
  });
});
