import { BibleHubError } from "./errors.js";
import { createPageFetcher } from "./http.js";
import { parseChapterHtml } from "./parsers/chapter.js";
import { parseParallelHtml } from "./parsers/parallel.js";
import { parsePassageReference } from "./reference.js";
import {
  isTranslationSupportedForTestament,
  resolveTranslation,
} from "./translations.js";
import type {
  ParallelPassage,
  Passage,
  PassageFootnote,
  ReadParallelPassageOptions,
  ReadPassageOptions,
} from "./types.js";

function formatOmittedNote(omittedVerses: readonly number[], translationCode: string): string {
  if (omittedVerses.length === 1) {
    return `Verse ${omittedVerses[0]} is omitted in ${translationCode} (see footnotes or compare with KJV).`;
  }
  return `Verses ${omittedVerses.join(", ")} are omitted in ${translationCode} (see footnotes or compare with KJV).`;
}

function collectRelevantFootnotes(
  allFootnotes: readonly PassageFootnote[],
  start: number,
  end: number,
  omittedInSlice: readonly number[],
): PassageFootnote[] {
  const result = allFootnotes.filter((f) => f.verse >= start && f.verse <= end);
  if (omittedInSlice.length === 0) {
    return result;
  }

  const seen = new Set(result.map((f) => `${f.verse}:${f.marker}`));
  for (const omittedVerse of omittedInSlice) {
    const hasDirectNote = result.some((f) => f.verse === omittedVerse);
    if (hasDirectNote) {
      continue;
    }
    const verseMention = new RegExp(`\\b${omittedVerse}\\b`);
    for (const candidate of allFootnotes) {
      const key = `${candidate.verse}:${candidate.marker}`;
      if (
        candidate.verse === omittedVerse - 1 &&
        !seen.has(key) &&
        verseMention.test(candidate.text)
      ) {
        result.push(candidate);
        seen.add(key);
      }
    }
  }

  result.sort((a, b) => a.verse - b.verse || a.marker.localeCompare(b.marker));
  return result;
}

export async function readPassage(
  referenceInput: string,
  options: ReadPassageOptions = {},
): Promise<Passage> {
  const ref = parsePassageReference(referenceInput);
  const translation = resolveTranslation(options.translation, options.env);
  if (!isTranslationSupportedForTestament(translation, ref.testament)) {
    const coveredTestament =
      translation.coverage === "nt" ? "New Testament" : "Old Testament";
    const requestedTestament =
      ref.testament === "ot" ? "Old Testament" : "New Testament";
    throw new BibleHubError(
      "TRANSLATION_UNSUPPORTED",
      `${translation.name} (${translation.code}) only covers the ${coveredTestament} and does not include ${ref.bookName} (${requestedTestament})`,
      {
        help: `Choose a full-Bible Translation instead (e.g. "bsb") for "${ref.canonical}".`,
        details: {
          passage: ref.canonical,
          translation: translation.code,
          coverage: translation.coverage,
          testament: ref.testament,
        },
      },
    );
  }
  const fetcher = createPageFetcher(options);
  const path = `/${translation.slug}/${ref.bookSlug}/${ref.chapter}.htm`;

  const result = await fetcher.fetchHtml(path, { refresh: options.refresh });
  if (result.status === 404 || result.html === null) {
    throw new BibleHubError(
      "PASSAGE_NOT_FOUND",
      `Passage "${ref.canonical}" was not found in ${translation.code}`,
      {
        help: `Verify the book and chapter in "${ref.canonical}" and retry.`,
        details: { passage: ref.canonical, translation: translation.code, path },
      },
    );
  }

  const parsed = parseChapterHtml(result.html, `${ref.canonical} (${translation.code})`);

  let headings = parsed.headings;
  let verses = parsed.verses;
  let footnotes = parsed.footnotes;
  let omittedVerses = parsed.omittedVerses;

  if (ref.startVerse !== undefined && ref.endVerse !== undefined) {
    const start = ref.startVerse;
    const end = ref.endVerse;
    const maxVerse = parsed.verses[parsed.verses.length - 1]?.verse ?? 0;

    if (end > maxVerse) {
      throw new BibleHubError(
        "PASSAGE_NOT_FOUND",
        `Verse ${start === end ? start : `${start}-${end}`} is out of range for ${ref.bookName} ${ref.chapter} (1-${maxVerse})`,
        {
          help: `Choose a verse between 1 and ${maxVerse}, e.g. "${ref.bookName} ${ref.chapter}:1".`,
          details: { passage: ref.canonical, max_verse: maxVerse },
        },
      );
    }

    verses = parsed.verses.filter((v) => v.verse >= start && v.verse <= end);
    if (verses.length === 0) {
      throw new BibleHubError(
        "PASSAGE_NOT_FOUND",
        `Verse ${start === end ? start : `${start}-${end}`} was not found in ${ref.bookName} ${ref.chapter} (1-${maxVerse})`,
        {
          help: `Choose a verse between 1 and ${maxVerse}, e.g. "${ref.bookName} ${ref.chapter}:1".`,
          details: { passage: ref.canonical, max_verse: maxVerse },
        },
      );
    }
    omittedVerses = verses.filter((v) => v.omitted).map((v) => v.verse);
    headings = parsed.headings.filter(
      (h) => h.before_verse >= start && h.before_verse <= end,
    );
    footnotes = collectRelevantFootnotes(
      parsed.footnotes,
      start,
      end,
      omittedVerses,
    );
  }

  return {
    passage: ref.canonical,
    translation: translation.code,
    translation_name: translation.name,
    headings,
    verses,
    ...(omittedVerses.length > 0 ? { omitted_verses: omittedVerses } : {}),
    footnotes,
    ...(omittedVerses.length > 0
      ? { note: formatOmittedNote(omittedVerses, translation.code) }
      : {}),
  };
}

export async function readParallelPassage(
  referenceInput: string,
  options: ReadParallelPassageOptions = {},
): Promise<ParallelPassage> {
  const ref = parsePassageReference(referenceInput);

  if (ref.startVerse === undefined || ref.endVerse === undefined) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Parallel comparison requires a single verse, not whole chapter "${ref.canonical}"`,
      {
        help: `Specify a single verse for parallel comparison, e.g. "${ref.bookName} ${ref.chapter}:1".`,
        details: {
          passage: ref.canonical,
          reason: "parallel_requires_single_verse",
          example_verse: `${ref.bookName} ${ref.chapter}:1`,
        },
      },
    );
  }

  if (ref.startVerse !== ref.endVerse) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Parallel comparison requires a single verse, not verse range "${ref.canonical}"`,
      {
        help: `Specify a single verse for parallel comparison, e.g. "${ref.bookName} ${ref.chapter}:${ref.startVerse}".`,
        details: {
          passage: ref.canonical,
          reason: "parallel_requires_single_verse",
          example_verse: `${ref.bookName} ${ref.chapter}:${ref.startVerse}`,
        },
      },
    );
  }

  const fetcher = createPageFetcher(options);
  const path = `/${ref.bookSlug}/${ref.chapter}-${ref.startVerse}.htm`;

  const result = await fetcher.fetchHtml(path, { refresh: options.refresh });
  if (result.status === 404 || result.html === null) {
    throw new BibleHubError(
      "PASSAGE_NOT_FOUND",
      `Parallel renderings for "${ref.canonical}" were not found`,
      {
        help: `Verify the verse number in "${ref.canonical}" and retry.`,
        details: { passage: ref.canonical, path },
      },
    );
  }

  const translations = parseParallelHtml(result.html, ref.canonical);

  return {
    passage: ref.canonical,
    count: translations.length,
    translations,
  };
}
