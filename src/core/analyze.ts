import { getChapterVerseCount } from "./chapter-verses.js";
import { parseCsvEnum } from "./csv-enum.js";
import { BibleHubError } from "./errors.js";
import { createPageFetcher, DEFAULT_MAX_CONCURRENCY } from "./http.js";
import { defineStrongs } from "./lexicon.js";
import { extractCoreOptions } from "./options.js";
import {
  type ParsedInterlinearToken,
  parseInterlinearHtml,
  toPublicInterlinearToken,
} from "./parsers/interlinear.js";
import { parseTextAnalysisHtml } from "./parsers/text-analysis.js";
import { parseVerseLexiconHtml } from "./parsers/verse-lexicon.js";
import { lookupBook, parsePassageReference } from "./reference.js";
import { filterInterlinearTokens } from "./word-match.js";
import type {
  AnalyzeIncludeView,
  AnalyzePassageOptions,
  AvailableWord,
  LexiconEntry,
  PassageAnalysis,
  PassageReference,
  VerseAnalysis,
} from "./types.js";

export const DEFAULT_MAX_ANALYZE_VERSES = 10;

export const ANALYZE_INCLUDE_VIEWS: readonly AnalyzeIncludeView[] = [
  "text",
  "lexicon",
] as const;

export function parseAnalyzeIncludes(
  input: string | readonly string[],
): AnalyzeIncludeView[] {
  return parseCsvEnum({
    input,
    validValues: ANALYZE_INCLUDE_VIEWS,
    errorCode: "INVALID_INCLUDE",
    emptyMessage: "Include view list cannot be empty",
    invalidLabel: "include view",
    help: `Valid include views: ${ANALYZE_INCLUDE_VIEWS.join(", ")} (comma-separated or array allowed, e.g. "text,lexicon").`,
    detailsValidKey: "valid_includes",
  });
}

interface ResolvedAnalyzeTarget {
  ref: PassageReference;
  startVerse: number;
  endVerse: number;
  cliTarget: string;
}

function resolveAnalyzeTarget(input: string): ResolvedAnalyzeTarget {
  const ref = parsePassageReference(input);
  const book = lookupBook(ref.bookSlug);

  if (ref.startVerse !== undefined) {
    return {
      ref,
      startVerse: ref.startVerse,
      endVerse: ref.endVerse ?? ref.startVerse,
      cliTarget: ref.canonical,
    };
  }

  // For verse-level analysis, single-chapter shorthand like "Jude 1" or "Philemon 1"
  // targets verse 1 ("Jude 1:1"), while bare book names like "Jude" target the full chapter.
  if (book?.chapters === 1 && /\s+1$/.test(input.trim())) {
    const verseOneRef: PassageReference = {
      ...ref,
      startVerse: 1,
      endVerse: 1,
      canonical: `${ref.bookName} 1:1`,
    };
    return {
      ref: verseOneRef,
      startVerse: 1,
      endVerse: 1,
      cliTarget: verseOneRef.canonical,
    };
  }

  const chapterVerseCount = getChapterVerseCount(ref.bookSlug, ref.chapter);
  if (chapterVerseCount === undefined) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Could not determine verse count for "${ref.canonical}"`,
      {
        help: `Specify an explicit verse range, e.g. "${ref.canonical}:1-10".`,
      },
    );
  }

  return {
    ref,
    startVerse: 1,
    endVerse: chapterVerseCount,
    // For bare single-chapter books ("Jude"), suggest `"Jude" --full` rather than
    // `"Jude 1" --full` because `"Jude 1"` resolves to verse 1 in `analyze`.
    cliTarget: book?.chapters === 1 ? ref.bookName : ref.canonical,
  };
}

function collectAvailableWords(
  tokenLists: readonly (readonly ParsedInterlinearToken[])[],
): AvailableWord[] {
  const seen = new Set<string>();
  const available: AvailableWord[] = [];
  for (const tokens of tokenLists) {
    for (const token of tokens) {
      const key = `${token.gloss}\0${token.transliteration}\0${token.surface}\0${token.strongs}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      available.push({
        gloss: token.gloss,
        transliteration: token.transliteration,
        surface: token.surface,
        strongs: token.strongs,
      });
    }
  }
  return available;
}

function collectDistinctStrongs(verses: readonly VerseAnalysis[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const verse of verses) {
    for (const token of verse.tokens) {
      const id = token.strongs.trim();
      if (id.length === 0 || seen.has(id)) {
        continue;
      }
      seen.add(id);
      ordered.push(id);
    }
  }
  return ordered;
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  maxConcurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }
  const limit = Math.max(1, Math.min(Math.floor(maxConcurrency), items.length));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await worker(items[currentIndex]!);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}

export async function analyzePassage(
  referenceInput: string,
  options: AnalyzePassageOptions = {},
): Promise<PassageAnalysis> {
  const includedViews =
    options.include !== undefined ? parseAnalyzeIncludes(options.include) : [];
  const includeText = includedViews.includes("text");
  const includeLexicon = includedViews.includes("lexicon");
  const { ref, startVerse, endVerse, cliTarget } =
    resolveAnalyzeTarget(referenceInput);

  let wordFilter: string | undefined;
  if (options.word !== undefined) {
    const trimmed = options.word.trim();
    if (trimmed.length === 0) {
      throw new BibleHubError(
        "INVALID_ARGUMENT",
        "word filter must be a non-empty search term",
        {
          help: 'Provide an English gloss, transliteration, or Greek/Hebrew word (e.g. "Word").',
          details: { reason: "empty_word", target: cliTarget },
        },
      );
    }
    wordFilter = trimmed;
  }

  if (options.define && wordFilter === undefined) {
    throw new BibleHubError(
      "INVALID_ARGUMENT",
      "define requires a word filter",
      {
        help: "Provide a word filter when define is enabled, or look up a specific Strong's Number directly.",
        details: { reason: "define_requires_word", target: cliTarget },
      },
    );
  }

  const totalVerses = endVerse - startVerse + 1;
  const maxVerses = Math.max(
    1,
    Math.floor(options.maxVerses ?? DEFAULT_MAX_ANALYZE_VERSES),
  );
  const truncated = !options.full && totalVerses > maxVerses;
  const fetchEnd = truncated ? startVerse + maxVerses - 1 : endVerse;
  const fetchCount = fetchEnd - startVerse + 1;

  const fetcher = createPageFetcher(options);
  const parsedVerses = await Promise.all(
    Array.from({ length: fetchCount }, (_, i) => startVerse + i).map(
      async (verseNum) => {
        const verseRef = `${ref.bookName} ${ref.chapter}:${verseNum}`;
        const interlinearPath = `/interlinear/${ref.bookSlug}/${ref.chapter}-${verseNum}.htm`;
        const textPath =
          ref.testament === "ot"
            ? `/texts/${ref.bookSlug}/${ref.chapter}-${verseNum}.htm`
            : `/text/${ref.bookSlug}/${ref.chapter}-${verseNum}.htm`;
        const lexiconPath = `/lexicon/${ref.bookSlug}/${ref.chapter}-${verseNum}.htm`;

        const [interlinearResult, textResult, lexiconResult] =
          await Promise.all([
            fetcher.fetchHtml(interlinearPath, { refresh: options.refresh }),
            includeText
              ? fetcher.fetchHtml(textPath, { refresh: options.refresh })
              : Promise.resolve(undefined),
            includeLexicon
              ? fetcher.fetchHtml(lexiconPath, { refresh: options.refresh })
              : Promise.resolve(undefined),
          ]);

        if (interlinearResult.status === 404 || interlinearResult.html === null) {
          throw new BibleHubError(
            "PASSAGE_NOT_FOUND",
            `Interlinear analysis for "${verseRef}" was not found`,
            {
              help: `Verify the book, chapter, and verse in "${ref.canonical}" and retry.`,
              details: {
                passage: ref.canonical,
                verse: verseNum,
                path: interlinearPath,
              },
            },
          );
        }

        const parsed = parseInterlinearHtml(interlinearResult.html, verseRef);
        const matchedTokens: ParsedInterlinearToken[] =
          wordFilter !== undefined
            ? filterInterlinearTokens(parsed.tokens, wordFilter)
            : parsed.tokens;

        const verseAnalysis: VerseAnalysis = {
          reference: verseRef,
          verse: verseNum,
          language: parsed.language,
          tokens: matchedTokens.map(toPublicInterlinearToken),
        };

        if (includeText) {
          if (
            !textResult ||
            textResult.status === 404 ||
            textResult.html === null
          ) {
            throw new BibleHubError(
              "PASSAGE_NOT_FOUND",
              `Critical manuscript texts for "${verseRef}" were not found`,
              {
                help: `Verify the book, chapter, and verse in "${ref.canonical}" and retry.`,
                details: {
                  passage: ref.canonical,
                  verse: verseNum,
                  path: textPath,
                },
              },
            );
          }
          verseAnalysis.text = parseTextAnalysisHtml(textResult.html, verseRef);
        }

        if (includeLexicon) {
          if (
            !lexiconResult ||
            lexiconResult.status === 404 ||
            lexiconResult.html === null
          ) {
            throw new BibleHubError(
              "PASSAGE_NOT_FOUND",
              `Translation-aligned lexicon tables for "${verseRef}" were not found`,
              {
                help: `Verify the book, chapter, and verse in "${ref.canonical}" and retry.`,
                details: {
                  passage: ref.canonical,
                  verse: verseNum,
                  path: lexiconPath,
                },
              },
            );
          }
          verseAnalysis.lexicon = parseVerseLexiconHtml(
            lexiconResult.html,
            verseRef,
          );
        }

        return {
          verse: verseAnalysis,
          allTokens: parsed.tokens,
        };
      },
    ),
  );

  const verses: VerseAnalysis[] = parsedVerses.map((item) => item.verse);
  const matchedTokenCount =
    wordFilter !== undefined
      ? verses.reduce((sum, verse) => sum + verse.tokens.length, 0)
      : undefined;

  let definitions: LexiconEntry[] | undefined;
  if (options.define && matchedTokenCount !== undefined && matchedTokenCount > 0) {
    const distinctStrongs = collectDistinctStrongs(verses);
    if (distinctStrongs.length > 0) {
      const coreOptions = extractCoreOptions(options);
      const concurrency = options.maxConcurrency ?? DEFAULT_MAX_CONCURRENCY;
      definitions = await mapWithConcurrency(
        distinctStrongs,
        concurrency,
        (strongsId) => defineStrongs(strongsId, coreOptions),
      );
    }
  }

  let message: string | undefined;
  let availableWords: AvailableWord[] | undefined;
  let help: string | undefined;

  if (wordFilter !== undefined && matchedTokenCount === 0) {
    availableWords = collectAvailableWords(
      parsedVerses.map((item) => item.allTokens),
    );
    message = truncated
      ? `0 tokens matched "${wordFilter}" in the first ${verses.length} of ${totalVerses} verses of ${ref.canonical}.`
      : `0 tokens matched "${wordFilter}" in ${ref.canonical}.`;
    help = truncated
      ? `Showing first ${verses.length} of ${totalVerses} verses. Retry with a word filter from the available glosses or transliterations above, or request full: true to search all ${totalVerses} verses.`
      : `Retry with a word filter from the available glosses or transliterations above, or omit the word filter to view all Interlinear Tokens.`;
  } else if (truncated) {
    const includeNote =
      includedViews.length > 0
        ? ` (preserving include: ${includedViews.join(",")})`
        : "";
    help = `Showing first ${verses.length} of ${totalVerses} verses for "${cliTarget}"${includeNote}. Request full: true to analyze all ${totalVerses} verses.`;
  }

  return {
    passage: ref.canonical,
    ...(wordFilter !== undefined ? { word: wordFilter } : {}),
    total_verses: totalVerses,
    verses_returned: verses.length,
    ...(matchedTokenCount !== undefined
      ? { matched_tokens: matchedTokenCount }
      : {}),
    ...(truncated ? { truncated: true as const } : {}),
    verses,
    ...(definitions !== undefined ? { definitions } : {}),
    ...(message !== undefined ? { message } : {}),
    ...(availableWords !== undefined
      ? { available_words: availableWords }
      : {}),
    ...(help !== undefined ? { help } : {}),
  };
}
