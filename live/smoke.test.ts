import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { decode } from "@toon-format/toon";
import { runCli } from "../src/cli/index.js";
import {
  analyzePassage,
  DEFAULT_LEXICON_TRUNCATION_CHARS,
  defineStrongs,
  getCacheStatus,
  listOccurrences,
  readParallelPassage,
  readPassage,
  type ConcordanceEntry,
  type LexiconEntry,
  type ParallelPassage,
  type Passage,
  type PassageAnalysis,
} from "../src/index.js";
import {
  assertDrift,
  createLiveCacheSession,
  type LiveCacheSession,
} from "./cache-env.js";

let liveCache: LiveCacheSession;

before(() => {
  liveCache = createLiveCacheSession("biblehub-live-smoke-");
});

after(() => {
  if (!liveCache) {
    return;
  }
  liveCache.cleanup();
  assert.equal(
    existsSync(liveCache.dir),
    false,
    `Expected temporary live cache directory ${liveCache.dir} to be removed on exit`,
  );
});

async function runLiveCli<T>(
  argv: readonly string[],
  context: string,
): Promise<T> {
  let stdout = "";
  let stderr = "";
  const code = await runCli(argv, {
    env: liveCache.env,
    stdout: (chunk) => {
      stdout += chunk;
    },
    stderr: (chunk) => {
      stderr += chunk;
    },
  });

  assertDrift(
    code === 0,
    context,
    `CLI \`biblehub ${argv.join(" ")}\` exited with code ${code}. stdout=${stdout.trim()} stderr=${stderr.trim()}`,
  );
  assertDrift(
    stderr === "",
    context,
    `CLI \`biblehub ${argv.join(" ")}\` wrote unexpected stderr: ${stderr.trim()}`,
  );
  assertDrift(
    stdout.trim().length > 0,
    context,
    `CLI \`biblehub ${argv.join(" ")}\` produced empty stdout`,
  );

  try {
    return decode(stdout) as T;
  } catch (err) {
    assertDrift(
      false,
      context,
      `Failed to decode TOON stdout (${err instanceof Error ? err.message : String(err)}): ${stdout.slice(0, 400)}`,
    );
  }
}

describe("live BibleHub drift smoke — read (BSB chapter/verse, NASB 2020, --parallel)", () => {
  it("reads full BSB chapter John 1 live with all 51 non-empty verses, headings, and footnotes", async () => {
    const context = "read John 1 (BSB chapter, /bsb/john/1.htm)";
    const passage = await runLiveCli<Passage>(["read", "John 1"], context);

    assertDrift(
      passage.passage === "John 1" && passage.translation === "BSB",
      context,
      `Expected passage "John 1" in "BSB", got ${JSON.stringify({ passage: passage.passage, translation: passage.translation })}`,
    );
    assertDrift(
      Array.isArray(passage.verses) && passage.verses.length === 51,
      context,
      `Expected 51 verses for John 1, got ${passage.verses?.length ?? "none"}`,
    );
    for (const verse of passage.verses) {
      assertDrift(
        typeof verse.text === "string" && verse.text.trim().length > 0,
        context,
        `Verse ${verse.verse} had empty text`,
      );
    }
    assertDrift(
      passage.verses[0]?.verse === 1 &&
        passage.verses[0].text.includes("In the beginning was the Word"),
      context,
      `Unexpected John 1:1 text: ${JSON.stringify(passage.verses[0])}`,
    );
    assertDrift(
      Array.isArray(passage.headings) && passage.headings.length > 0,
      context,
      `Expected section headings for BSB John 1, got ${passage.headings?.length ?? 0}`,
    );
    assertDrift(
      Array.isArray(passage.footnotes) && passage.footnotes.length > 0,
      context,
      `Expected translator footnotes for BSB John 1, got ${passage.footnotes?.length ?? 0}`,
    );
  });

  it("reads single BSB verse John 1:1 live via core API and CLI", async () => {
    const context = "read John 1:1 (BSB single verse)";
    const passage = await readPassage("John 1:1", { env: liveCache.env });

    assertDrift(
      passage.passage === "John 1:1" && passage.translation === "BSB",
      context,
      `Expected John 1:1 in BSB, got ${passage.passage} (${passage.translation})`,
    );
    assertDrift(
      passage.verses.length === 1 &&
        passage.verses[0]?.verse === 1 &&
        passage.verses[0].text.includes("In the beginning was the Word"),
      context,
      `Unexpected single-verse slice: ${JSON.stringify(passage.verses)}`,
    );

    const cliPassage = await runLiveCli<Passage>(["read", "John 1:1"], context);
    assertDrift(
      cliPassage.passage === "John 1:1" &&
        cliPassage.verses.length === 1 &&
        cliPassage.verses[0]?.text === passage.verses[0]?.text,
      context,
      `CLI single-verse output disagreed with core readPassage`,
    );
  });

  it("reads NASB 2020 (nasb2020 -> /nasb_/john/1.htm) live", async () => {
    const context = "read John 1:1 --translation nasb2020 (/nasb_/john/1.htm)";
    const passage = await runLiveCli<Passage>(
      ["read", "John 1:1", "--translation", "nasb2020"],
      context,
    );

    assertDrift(
      passage.translation === "NASB",
      context,
      `Expected translation code "NASB" for nasb2020, got "${passage.translation}"`,
    );
    assertDrift(
      passage.verses.length === 1 &&
        passage.verses[0]?.verse === 1 &&
        passage.verses[0].text.includes("In the beginning was the Word"),
      context,
      `Unexpected NASB 2020 John 1:1 verse payload: ${JSON.stringify(passage.verses)}`,
    );
  });

  it("reads parallel translations (--parallel) for John 1:1 live", async () => {
    const context = "read John 1:1 --parallel (/john/1-1.htm)";
    const parallel = await runLiveCli<ParallelPassage>(
      ["read", "John 1:1", "--parallel"],
      context,
    );

    assertDrift(
      parallel.passage === "John 1:1",
      context,
      `Expected passage "John 1:1", got "${parallel.passage}"`,
    );
    assertDrift(
      parallel.count >= 30 && parallel.translations.length === parallel.count,
      context,
      `Expected >= 30 parallel translations, got count=${parallel.count} length=${parallel.translations?.length ?? 0}`,
    );

    const bySlug = new Map(parallel.translations.map((t) => [t.slug, t]));
    for (const requiredSlug of ["bsb", "niv", "nasb_", "kjv"]) {
      const rendering = bySlug.get(requiredSlug);
      assertDrift(
        Boolean(rendering && rendering.text.trim().length > 0),
        context,
        `Missing or empty parallel rendering for slug "${requiredSlug}"`,
      );
    }

    // Core API matches live cache cleanly
    const coreParallel = await readParallelPassage("John 1:1", {
      env: liveCache.env,
    });
    assertDrift(
      coreParallel.count === parallel.count,
      context,
      `Core readParallelPassage count (${coreParallel.count}) disagreed with CLI (${parallel.count})`,
    );
  });
});

describe("live BibleHub drift smoke — analyze (NT Greek, OT Hebrew, OT Aramaic, --include, --word --define)", () => {
  it("analyzes NT Greek John 1:1 live with expected Interlinear Tokens and Strong's Numbers", async () => {
    const context = "analyze John 1:1 (NT Greek, /interlinear/john/1-1.htm)";
    const analysis = await runLiveCli<PassageAnalysis>(
      ["analyze", "John 1:1"],
      context,
    );

    const verse = analysis.verses?.[0];
    assertDrift(
      Boolean(verse) && verse!.language === "greek",
      context,
      `Expected Greek VerseAnalysis for John 1:1, got ${JSON.stringify(verse?.language)}`,
    );
    assertDrift(
      verse!.tokens.length >= 15,
      context,
      `Expected >= 15 Greek interlinear tokens in John 1:1, got ${verse!.tokens.length}`,
    );

    const strongsSet = new Set(verse!.tokens.map((t) => t.strongs));
    for (const expected of ["G1722", "G746", "G3056", "G2316"]) {
      assertDrift(
        strongsSet.has(expected),
        context,
        `Missing expected Strong's Number ${expected}; saw [${[...strongsSet].join(", ")}]`,
      );
    }
    for (const token of verse!.tokens) {
      assertDrift(
        token.surface.length > 0 &&
          token.transliteration.length > 0 &&
          token.gloss.length > 0 &&
          token.strongs.startsWith("G"),
        context,
        `Malformed Greek InterlinearToken: ${JSON.stringify(token)}`,
      );
    }
  });

  it("analyzes OT Hebrew Genesis 1:1 live with expected Hebrew Strong's Numbers", async () => {
    const context =
      "analyze Genesis 1:1 (OT Hebrew, /interlinear/genesis/1-1.htm)";
    const analysis = await runLiveCli<PassageAnalysis>(
      ["analyze", "Genesis 1:1"],
      context,
    );

    const verse = analysis.verses?.[0];
    assertDrift(
      Boolean(verse) && verse!.language === "hebrew",
      context,
      `Expected Hebrew VerseAnalysis for Genesis 1:1, got ${JSON.stringify(verse?.language)}`,
    );
    assertDrift(
      verse!.tokens.length >= 7,
      context,
      `Expected >= 7 Hebrew interlinear tokens in Genesis 1:1, got ${verse!.tokens.length}`,
    );

    const strongsSet = new Set(verse!.tokens.map((t) => t.strongs));
    for (const expected of ["H7225", "H1254", "H430", "H8064", "H776"]) {
      assertDrift(
        strongsSet.has(expected),
        context,
        `Missing expected Hebrew Strong's Number ${expected}; saw [${[...strongsSet].join(", ")}]`,
      );
    }
  });

  it("analyzes OT Biblical Aramaic Daniel 2:4 live with expected Aramaic Strong's Numbers", async () => {
    const context =
      "analyze Daniel 2:4 (OT Biblical Aramaic, /interlinear/daniel/2-4.htm)";
    const analysis = await analyzePassage("Daniel 2:4", { env: liveCache.env });

    const verse = analysis.verses?.[0];
    assertDrift(
      Boolean(verse) && verse!.language === "hebrew",
      context,
      `Expected BibleHub hebrew-indexed VerseAnalysis for Daniel 2:4, got ${JSON.stringify(verse?.language)}`,
    );
    assertDrift(
      verse!.tokens.length >= 10,
      context,
      `Expected >= 10 tokens in Daniel 2:4, got ${verse!.tokens.length}`,
    );

    const strongsSet = new Set(verse!.tokens.map((t) => t.strongs));
    for (const expected of ["H4430", "H2493", "H5649"]) {
      assertDrift(
        strongsSet.has(expected),
        context,
        `Missing expected Aramaic Strong's Number ${expected}; saw [${[...strongsSet].join(", ")}]`,
      );
    }
  });

  it("analyzes John 1:1 with --include text,lexicon live", async () => {
    const context =
      "analyze John 1:1 --include text,lexicon (/text/john/1-1.htm & /lexicon/john/1-1.htm)";
    const analysis = await runLiveCli<PassageAnalysis>(
      ["analyze", "John 1:1", "--include", "text,lexicon"],
      context,
    );

    const verse = analysis.verses?.[0];
    assertDrift(
      Boolean(verse?.text) && verse!.text!.length >= 5,
      context,
      `Expected >= 5 critical Greek text editions, got ${verse?.text?.length ?? 0}`,
    );
    for (const edition of verse!.text!) {
      assertDrift(
        edition.name.trim().length > 0 && edition.text.trim().length > 0,
        context,
        `Empty critical text edition entry: ${JSON.stringify(edition)}`,
      );
    }

    assertDrift(
      Boolean(verse?.lexicon) &&
        verse!.lexicon!.nasb.length >= 5 &&
        verse!.lexicon!.kjv.length >= 5,
      context,
      `Expected non-empty NASB (${verse?.lexicon?.nasb?.length ?? 0}) and KJV (${verse?.lexicon?.kjv?.length ?? 0}) verse lexicon entries`,
    );
    assertDrift(
      verse!.lexicon!.nasb.some((row) => row.strongs === "G3056"),
      context,
      `Expected NASB verse lexicon alignment table to include G3056`,
    );
  });

  it('analyzes John 1:1 with --word "Word" --define live and deduplicates G3056', async () => {
    const context =
      'analyze John 1:1 --word "Word" --define (/interlinear/john/1-1.htm + /greek/3056.htm)';
    const analysis = await runLiveCli<PassageAnalysis>(
      ["analyze", "John 1:1", "--word", "Word", "--define"],
      context,
    );

    assertDrift(
      analysis.word === "Word" && analysis.matched_tokens === 3,
      context,
      `Expected 3 matched tokens for "Word" in John 1:1, got matched_tokens=${analysis.matched_tokens}`,
    );
    assertDrift(
      analysis.verses[0]?.tokens.every((t) => t.strongs === "G3056") === true,
      context,
      `Expected all matched tokens to carry G3056, got ${JSON.stringify(analysis.verses[0]?.tokens.map((t) => t.strongs))}`,
    );
    assertDrift(
      Array.isArray(analysis.definitions) && analysis.definitions.length === 1,
      context,
      `Expected exactly 1 deduplicated LexiconEntry attachment, got ${analysis.definitions?.length ?? 0}`,
    );
    assertDrift(
      analysis.definitions![0]?.strongs === "G3056" &&
        analysis.definitions![0]?.lexicon?.truncated === true,
      context,
      `Expected attached truncated G3056 definition, got ${JSON.stringify(analysis.definitions![0]?.strongs)}`,
    );
  });
});

describe("live BibleHub drift smoke — define (G3056, H7225, H1254a)", () => {
  it("defines Greek G3056 (logos) live with expected sections and default truncation", async () => {
    const context = "define G3056 (/greek/3056.htm)";
    const entry = await runLiveCli<LexiconEntry>(["define", "G3056"], context);

    assertDrift(
      entry.strongs === "G3056" && entry.language === "greek",
      context,
      `Unexpected identifier/language: ${entry.strongs} (${entry.language})`,
    );
    assertDrift(
      Boolean(entry.summary?.original_word && entry.summary?.transliteration),
      context,
      `Missing summary original_word or transliteration: ${JSON.stringify(entry.summary)}`,
    );
    assertDrift(
      Boolean(entry.strongs_concordance && entry.strongs_concordance.length > 20),
      context,
      "Missing or empty Strong's Exhaustive Concordance section",
    );
    assertDrift(
      Boolean(entry.helps_word_studies && entry.helps_word_studies.length > 20),
      context,
      "Missing or empty HELPS Word-studies section for Greek G3056",
    );
    assertDrift(
      Boolean(
        entry.nas_concordance && entry.nas_concordance.translations.length >= 10,
      ),
      context,
      `Expected NAS Exhaustive Concordance translation counts, got ${entry.nas_concordance?.translations?.length ?? 0}`,
    );
    assertDrift(
      entry.lexicon?.source === "Thayer's Greek Lexicon" &&
        entry.lexicon.truncated === true &&
        entry.lexicon.total_chars > DEFAULT_LEXICON_TRUNCATION_CHARS &&
        entry.lexicon.text.length <= DEFAULT_LEXICON_TRUNCATION_CHARS,
      context,
      `Unexpected Thayer's Greek Lexicon section: ${JSON.stringify({ source: entry.lexicon?.source, truncated: entry.lexicon?.truncated, total_chars: entry.lexicon?.total_chars, text_len: entry.lexicon?.text.length })}`,
    );
    assertDrift(
      Boolean(entry.topical_lexicon) &&
        entry.topical_lexicon!.truncated === true &&
        entry.topical_lexicon!.total_chars > DEFAULT_LEXICON_TRUNCATION_CHARS &&
        entry.topical_lexicon!.text.length <= DEFAULT_LEXICON_TRUNCATION_CHARS,
      context,
      `Unexpected Topical Lexicon section: ${JSON.stringify({ truncated: entry.topical_lexicon?.truncated, total_chars: entry.topical_lexicon?.total_chars })}`,
    );
    assertDrift(
      Array.isArray(entry.forms_and_transliterations) &&
        entry.forms_and_transliterations.length > 0,
      context,
      "Expected non-empty forms_and_transliterations for G3056",
    );
  });

  it("defines Hebrew H7225 (reshith) live with Brown-Driver-Briggs, NAS, and Topical sections", async () => {
    const context = "define H7225 (/hebrew/7225.htm)";
    const entry = await defineStrongs("H7225", { env: liveCache.env });

    assertDrift(
      entry.strongs === "H7225" && entry.language === "hebrew",
      context,
      `Unexpected identifier/language: ${entry.strongs} (${entry.language})`,
    );
    assertDrift(
      Boolean(entry.summary?.original_word && entry.summary?.transliteration),
      context,
      `Missing summary fields on H7225: ${JSON.stringify(entry.summary)}`,
    );
    assertDrift(
      Boolean(entry.strongs_concordance && entry.strongs_concordance.length > 20),
      context,
      "Missing Strong's Exhaustive Concordance on H7225",
    );
    assertDrift(
      Boolean(
        entry.nas_concordance && entry.nas_concordance.translations.length >= 5,
      ),
      context,
      `Expected NAS translation frequency rows on H7225, got ${entry.nas_concordance?.translations?.length ?? 0}`,
    );
    assertDrift(
      entry.lexicon?.source === "Brown-Driver-Briggs" &&
        entry.lexicon.truncated === true &&
        entry.lexicon.total_chars > DEFAULT_LEXICON_TRUNCATION_CHARS,
      context,
      `Unexpected Brown-Driver-Briggs section on H7225: ${JSON.stringify({ source: entry.lexicon?.source, truncated: entry.lexicon?.truncated, total_chars: entry.lexicon?.total_chars })}`,
    );
    assertDrift(
      Boolean(entry.topical_lexicon) &&
        entry.topical_lexicon!.truncated === true &&
        entry.topical_lexicon!.total_chars > DEFAULT_LEXICON_TRUNCATION_CHARS,
      context,
      `Unexpected Topical Lexicon section on H7225`,
    );
  });

  it("defines Hebrew homograph H1254a live with base_entry H1254 and actionable pointer hint", async () => {
    const context = "define H1254a (/hebrew/1254a.htm)";
    const entry = await runLiveCli<LexiconEntry>(["define", "H1254a"], context);

    assertDrift(
      entry.strongs === "H1254a" && entry.language === "hebrew",
      context,
      `Expected H1254a (hebrew), got ${entry.strongs} (${entry.language})`,
    );
    assertDrift(
      entry.base_entry === "H1254",
      context,
      `Expected base_entry "H1254", got ${JSON.stringify(entry.base_entry)}`,
    );
    assertDrift(
      Boolean(entry.summary?.transliteration || entry.summary?.title),
      context,
      `Missing homograph summary on H1254a: ${JSON.stringify(entry.summary)}`,
    );
    assertDrift(
      Boolean(
        entry.nas_concordance && entry.nas_concordance.translations.length > 0,
      ),
      context,
      `Expected non-empty NAS translations on H1254a, got ${entry.nas_concordance?.translations?.length ?? 0}`,
    );
    assertDrift(
      Array.isArray(entry.help) &&
        entry.help.some((hint) => hint.includes("biblehub define H1254")),
      context,
      `Expected help hint pointing to base entry H1254, got ${JSON.stringify(entry.help)}`,
    );
  });
});

describe("live BibleHub drift smoke — occurrences (H7225) and temp cache verification", () => {
  it("lists Concordance Entry occurrences for H7225 live with book filtering and pagination", async () => {
    const context = "occurrences H7225 (/hebrew/strongs_7225.htm)";
    const page1 = await runLiveCli<ConcordanceEntry>(
      ["occurrences", "H7225"],
      context,
    );

    assertDrift(
      page1.strongs === "H7225" && page1.language === "hebrew",
      context,
      `Unexpected Strong's metadata: ${page1.strongs} (${page1.language})`,
    );
    assertDrift(
      page1.total_occurrences >= 40 && page1.available_occurrences >= 40,
      context,
      `Expected >= 40 occurrences for H7225, got total=${page1.total_occurrences}, available=${page1.available_occurrences}`,
    );
    assertDrift(
      page1.returned === 25 && page1.occurrences.length === 25,
      context,
      `Expected default page of 25 occurrences, got returned=${page1.returned}, length=${page1.occurrences?.length ?? 0}`,
    );
    assertDrift(
      page1.occurrences[0]?.reference === "Genesis 1:1" &&
        page1.occurrences[0].book === "genesis" &&
        page1.occurrences[0].original.trim().length > 0,
      context,
      `Unexpected first occurrence for H7225: ${JSON.stringify(page1.occurrences[0])}`,
    );

    // Book filtering + pagination via core API (served from isolated temp cache)
    const genesisOnly = await listOccurrences("H7225", {
      env: liveCache.env,
      book: "genesis",
    });
    assertDrift(
      genesisOnly.book === "genesis" &&
        genesisOnly.returned > 0 &&
        genesisOnly.occurrences.every((o) => o.book === "genesis"),
      `${context} (--book genesis)`,
      `Expected non-zero Genesis-only occurrences, got returned=${genesisOnly.returned}`,
    );

    const paginated = await listOccurrences("H7225", {
      env: liveCache.env,
      limit: 5,
      offset: 5,
    });
    assertDrift(
      paginated.offset === 5 &&
        paginated.limit === 5 &&
        paginated.returned === 5 &&
        paginated.occurrences[0]?.reference !== page1.occurrences[0]?.reference,
      `${context} (--limit 5 --offset 5)`,
      `Pagination slice did not advance: offset=${paginated.offset}, returned=${paginated.returned}`,
    );
  });

  it("populated only the isolated temporary BIBLEHUB_CACHE_DIR with fetched pages", async () => {
    const status = await getCacheStatus({ env: liveCache.env });
    assert.equal(status.cache_dir, liveCache.dir);
    assertDrift(
      status.page_count >= 10 && status.total_bytes > 0,
      "live cache isolation",
      `Expected >= 10 live cached pages in temp cache dir, got page_count=${status.page_count}, total_bytes=${status.total_bytes}`,
    );
  });
});
