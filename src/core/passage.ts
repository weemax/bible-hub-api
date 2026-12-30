import { BibleHubError } from "./errors.js";
import { createPageFetcher } from "./http.js";
import { parseChapterHtml } from "./parsers/chapter.js";
import { parsePassageReference } from "./reference.js";
import type { Passage, ReadPassageOptions } from "./types.js";

const DEFAULT_TRANSLATION_SLUG = "bsb";
const DEFAULT_TRANSLATION_CODE = "BSB";
const DEFAULT_TRANSLATION_NAME = "Berean Standard Bible";

export async function readPassage(
  referenceInput: string,
  options: ReadPassageOptions = {},
): Promise<Passage> {
  const ref = parsePassageReference(referenceInput);
  const fetcher = createPageFetcher(options);
  const path = `/${DEFAULT_TRANSLATION_SLUG}/${ref.bookSlug}/${ref.chapter}.htm`;

  const result = await fetcher.fetchHtml(path, { refresh: options.refresh });
  if (result.status === 404 || result.html === null) {
    throw new BibleHubError(
      "PASSAGE_NOT_FOUND",
      `Passage "${ref.canonical}" was not found in ${DEFAULT_TRANSLATION_CODE}`,
      {
        help: `Verify the book and chapter in "${ref.canonical}" and retry.`,
        details: { passage: ref.canonical, translation: DEFAULT_TRANSLATION_CODE, path },
      },
    );
  }

  const parsed = parseChapterHtml(result.html, `${ref.canonical} (${DEFAULT_TRANSLATION_CODE})`);

  let headings = parsed.headings;
  let verses = parsed.verses;
  let footnotes = parsed.footnotes;

  if (ref.startVerse !== undefined && ref.endVerse !== undefined) {
    const start = ref.startVerse;
    const end = ref.endVerse;
    const maxVerse = parsed.verses[parsed.verses.length - 1]?.verse ?? 0;

    if (end > maxVerse) {
      throw new BibleHubError(
        "PASSAGE_NOT_FOUND",
        `Verse ${start === end ? start : `${start}-${end}`} is out of range for ${ref.bookName} ${ref.chapter} (1-${maxVerse})`,
        {
          help: `Choose a verse between 1 and ${maxVerse}, e.g. \`biblehub read "${ref.bookName} ${ref.chapter}:1"\`.`,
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
          help: `Choose a verse between 1 and ${maxVerse}, e.g. \`biblehub read "${ref.bookName} ${ref.chapter}:1"\`.`,
          details: { passage: ref.canonical, max_verse: maxVerse },
        },
      );
    }
    headings = parsed.headings.filter(
      (h) => h.before_verse >= start && h.before_verse <= end,
    );
    footnotes = parsed.footnotes.filter(
      (f) => f.verse >= start && f.verse <= end,
    );
  }

  return {
    passage: ref.canonical,
    translation: DEFAULT_TRANSLATION_CODE,
    translation_name: DEFAULT_TRANSLATION_NAME,
    headings,
    verses,
    footnotes,
  };
}
