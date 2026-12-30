import { getChapterVerseCount } from "./chapter-verses.js";
import { BibleHubError } from "./errors.js";
import { createPageFetcher } from "./http.js";
import {
  parseInterlinearHtml,
  toPublicInterlinearToken,
} from "./parsers/interlinear.js";
import { parseTextAnalysisHtml } from "./parsers/text-analysis.js";
import { parseVerseLexiconHtml } from "./parsers/verse-lexicon.js";
import { lookupBook, parsePassageReference } from "./reference.js";
import type {
  AnalyzeIncludeView,
  AnalyzePassageOptions,
  PassageAnalysis,
  PassageReference,
  VerseAnalysis,
} from "./types.js";

export const DEFAULT_MAX_ANALYZE_VERSES = 10;

export const ANALYZE_INCLUDE_VIEWS: readonly AnalyzeIncludeView[] = [
  "text",
  "lexicon",
] as const;

const VALID_INCLUDE_SET = new Set<string>(ANALYZE_INCLUDE_VIEWS);

export function parseAnalyzeIncludes(
  input: string | readonly string[],
): AnalyzeIncludeView[] {
  const rawItems =
    typeof input === "string"
      ? input.split(",")
      : input.flatMap((part) => part.split(","));

  if (rawItems.length === 0) {
    throw new BibleHubError(
      "INVALID_INCLUDE",
      "Include view list cannot be empty",
      {
        help: `Valid --include values: ${ANALYZE_INCLUDE_VIEWS.join(", ")} (comma-separated allowed, e.g. \`biblehub analyze "John 1:1" --include text,lexicon\`).`,
        details: { input, valid_includes: [...ANALYZE_INCLUDE_VIEWS] },
      },
    );
  }

  const parsed: AnalyzeIncludeView[] = [];
  const seen = new Set<AnalyzeIncludeView>();
  const invalid: string[] = [];

  for (const raw of rawItems) {
    const normalized = raw.trim().toLowerCase();
    if (!normalized || !VALID_INCLUDE_SET.has(normalized)) {
      invalid.push(raw.trim() || "(empty)");
      continue;
    }
    const view = normalized as AnalyzeIncludeView;
    if (!seen.has(view)) {
      seen.add(view);
      parsed.push(view);
    }
  }

  if (invalid.length > 0 || parsed.length === 0) {
    const invalidDesc = invalid.map((s) => `"${s}"`).join(", ");
    throw new BibleHubError(
      "INVALID_INCLUDE",
      `Invalid --include value${invalid.length > 1 ? "s" : ""}: ${invalidDesc}`,
      {
        help: `Valid --include values: ${ANALYZE_INCLUDE_VIEWS.join(", ")} (comma-separated allowed, e.g. \`biblehub analyze "John 1:1" --include text,lexicon\`).`,
        details: {
          input,
          invalid,
          valid_includes: [...ANALYZE_INCLUDE_VIEWS],
        },
      },
    );
  }

  return parsed;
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
        help: `Specify an explicit verse range, e.g. \`biblehub analyze "${ref.canonical}:1-10"\`.`,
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
  const totalVerses = endVerse - startVerse + 1;
  const maxVerses = Math.max(
    1,
    Math.floor(options.maxVerses ?? DEFAULT_MAX_ANALYZE_VERSES),
  );
  const truncated = !options.full && totalVerses > maxVerses;
  const fetchEnd = truncated ? startVerse + maxVerses - 1 : endVerse;
  const fetchCount = fetchEnd - startVerse + 1;

  const fetcher = createPageFetcher(options);
  const verses: VerseAnalysis[] = await Promise.all(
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
        const verseAnalysis: VerseAnalysis = {
          reference: verseRef,
          verse: verseNum,
          language: parsed.language,
          tokens: parsed.tokens.map(toPublicInterlinearToken),
        };

        if (includeText) {
          if (
            !textResult ||
            textResult.status === 404 ||
            textResult.html === null
          ) {
            throw new BibleHubError(
              "PASSAGE_NOT_FOUND",
              `Text analysis page for "${verseRef}" was not found`,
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
              `Verse lexicon page for "${verseRef}" was not found`,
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

        return verseAnalysis;
      },
    ),
  );

  const includeFlagHint =
    includedViews.length > 0 ? ` --include ${includedViews.join(",")}` : "";

  return {
    passage: ref.canonical,
    total_verses: totalVerses,
    verses_returned: verses.length,
    ...(truncated ? { truncated: true as const } : {}),
    verses,
    ...(truncated
      ? {
          help: `Showing first ${verses.length} of ${totalVerses} verses. Run \`biblehub analyze "${cliTarget}"${includeFlagHint} --full\` to analyze all ${totalVerses} verses.`,
        }
      : {}),
  };
}

export const analyzeVerse = analyzePassage;
