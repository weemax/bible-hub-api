import { getChapterVerseCount } from "./chapter-verses.js";
import { BibleHubError } from "./errors.js";
import { createPageFetcher } from "./http.js";
import {
  parseInterlinearHtml,
  toPublicInterlinearToken,
} from "./parsers/interlinear.js";
import { lookupBook, parsePassageReference } from "./reference.js";
import type {
  AnalyzePassageOptions,
  PassageAnalysis,
  PassageReference,
  VerseAnalysis,
} from "./types.js";

export const DEFAULT_MAX_ANALYZE_VERSES = 10;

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
        const path = `/interlinear/${ref.bookSlug}/${ref.chapter}-${verseNum}.htm`;
        const result = await fetcher.fetchHtml(path, {
          refresh: options.refresh,
        });

        if (result.status === 404 || result.html === null) {
          throw new BibleHubError(
            "PASSAGE_NOT_FOUND",
            `Interlinear analysis for "${verseRef}" was not found`,
            {
              help: `Verify the book, chapter, and verse in "${ref.canonical}" and retry.`,
              details: { passage: ref.canonical, verse: verseNum, path },
            },
          );
        }

        const parsed = parseInterlinearHtml(result.html, verseRef);
        return {
          reference: verseRef,
          verse: verseNum,
          language: parsed.language,
          tokens: parsed.tokens.map(toPublicInterlinearToken),
        };
      },
    ),
  );

  return {
    passage: ref.canonical,
    total_verses: totalVerses,
    verses_returned: verses.length,
    ...(truncated ? { truncated: true as const } : {}),
    verses,
    ...(truncated
      ? {
          help: `Showing first ${verses.length} of ${totalVerses} verses. Run \`biblehub analyze "${cliTarget}" --full\` to analyze all ${totalVerses} verses.`,
        }
      : {}),
  };
}

export const analyzeVerse = analyzePassage;
