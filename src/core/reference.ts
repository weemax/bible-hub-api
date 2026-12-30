import { BibleHubError } from "./errors.js";
import type { PassageReference } from "./types.js";

export interface BookMetadata {
  slug: string;
  name: string;
  chapters: number;
  aliases: readonly string[];
}

// Initial canonical book entries for tracer bullet; Ticket #4 expands to all 66 books & aliases.
const BOOKS: readonly BookMetadata[] = [
  { slug: "genesis", name: "Genesis", chapters: 50, aliases: ["gen", "ge", "gn"] },
  { slug: "psalms", name: "Psalms", chapters: 150, aliases: ["psalm", "ps", "psa"] },
  { slug: "matthew", name: "Matthew", chapters: 28, aliases: ["matt", "mt"] },
  { slug: "john", name: "John", chapters: 21, aliases: ["jn", "jhn"] },
  { slug: "jude", name: "Jude", chapters: 1, aliases: ["jud"] },
];

const BOOK_LOOKUP = new Map<string, BookMetadata>();
for (const book of BOOKS) {
  BOOK_LOOKUP.set(normalizeBookKey(book.name), book);
  BOOK_LOOKUP.set(normalizeBookKey(book.slug.replace(/_/g, " ")), book);
  for (const alias of book.aliases) {
    BOOK_LOOKUP.set(normalizeBookKey(alias), book);
  }
}

function normalizeBookKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
}

function formatCanonicalReference(
  bookName: string,
  chapter: number,
  startVerse?: number,
  endVerse?: number,
): string {
  if (startVerse === undefined) {
    return `${bookName} ${chapter}`;
  }
  if (endVerse === undefined || endVerse === startVerse) {
    return `${bookName} ${chapter}:${startVerse}`;
  }
  return `${bookName} ${chapter}:${startVerse}-${endVerse}`;
}

export function parsePassageReference(input: string): PassageReference {
  const trimmed = input.trim().replace(/[–—]/g, "-");
  if (!trimmed) {
    throw new BibleHubError("INVALID_REFERENCE", "Passage reference cannot be empty", {
      help: 'Provide a Scripture passage such as "John 1", "John 1:1", or "John 1:1-5".',
    });
  }

  // Detect cross-chapter ranges like "John 1:50-2:5" or "John 1-2"
  const crossChapterMatch = trimmed.match(
    /^([1-3]?\s*[A-Za-z][A-Za-z.\s]*?)\s+(\d+)(?::(\d+))?\s*-\s*(\d+):(\d+)$/,
  );
  if (crossChapterMatch) {
    const rawBook = crossChapterMatch[1]!.trim();
    const startCh = crossChapterMatch[2]!;
    const endCh = crossChapterMatch[4]!;
    throw new BibleHubError(
      "CROSS_CHAPTER_UNSUPPORTED",
      `Cross-chapter passage range "${input}" is not supported`,
      {
        help: `Split the request by chapter, e.g. \`biblehub read "${rawBook} ${startCh}"\` and \`biblehub read "${rawBook} ${endCh}"\`.`,
      },
    );
  }

  const chapterRangeMatch = trimmed.match(
    /^([1-3]?\s*[A-Za-z][A-Za-z.\s]*?)\s+(\d+)\s*-\s*(\d+)$/,
  );
  if (chapterRangeMatch) {
    const rawBook = chapterRangeMatch[1]!.trim();
    const startCh = chapterRangeMatch[2]!;
    const endCh = chapterRangeMatch[3]!;
    throw new BibleHubError(
      "CROSS_CHAPTER_UNSUPPORTED",
      `Cross-chapter passage range "${input}" is not supported`,
      {
        help: `Split the request by chapter, e.g. \`biblehub read "${rawBook} ${startCh}"\` and \`biblehub read "${rawBook} ${endCh}"\`.`,
      },
    );
  }

  const match = trimmed.match(
    /^([1-3]?\s*[A-Za-z][A-Za-z.\s]*?)\s+(\d+)(?::(\d+)(?:\s*-\s*(\d+))?)?$/,
  );
  if (!match) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Invalid passage reference "${input}"`,
      {
        help: 'Use a single-chapter reference such as "John 1", "John 1:1", or "John 1:1-5".',
      },
    );
  }

  const rawBook = match[1]!;
  const chapter = Number.parseInt(match[2]!, 10);
  const startVerse = match[3] !== undefined ? Number.parseInt(match[3], 10) : undefined;
  const endVerse =
    match[4] !== undefined
      ? Number.parseInt(match[4], 10)
      : startVerse;

  const book = BOOK_LOOKUP.get(normalizeBookKey(rawBook));
  if (!book) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Unknown book "${rawBook.trim()}" in passage reference "${input}"`,
      {
        help: 'Use a recognized canonical book name such as "John 1:1-5".',
      },
    );
  }

  if (chapter < 1 || chapter > book.chapters) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Chapter ${chapter} is out of range for ${book.name} (1-${book.chapters})`,
      {
        help: `Choose a chapter between 1 and ${book.chapters}, e.g. \`biblehub read "${book.name} 1"\`.`,
      },
    );
  }

  if (startVerse !== undefined && startVerse < 1) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Verse number must be at least 1 in "${input}"`,
      {
        help: `Use a positive verse number, e.g. \`biblehub read "${book.name} ${chapter}:1"\`.`,
      },
    );
  }

  if (
    startVerse !== undefined &&
    endVerse !== undefined &&
    endVerse < startVerse
  ) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Verse range "${startVerse}-${endVerse}" is inverted in "${input}"`,
      {
        help: `Use an ascending verse range, e.g. \`biblehub read "${book.name} ${chapter}:${endVerse}-${startVerse}"\`.`,
      },
    );
  }

  return {
    bookSlug: book.slug,
    bookName: book.name,
    chapter,
    ...(startVerse !== undefined ? { startVerse, endVerse } : {}),
    canonical: formatCanonicalReference(book.name, chapter, startVerse, endVerse),
  };
}
