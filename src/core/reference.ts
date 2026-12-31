import { BibleHubError } from "./errors.js";
import type { PassageReference, Testament } from "./types.js";

export interface BookMetadata {
  slug: string;
  name: string;
  chapters: number;
  testament: Testament;
  aliases: readonly string[];
}

export const BOOKS: readonly BookMetadata[] = [
  // Old Testament (39 books)
  { slug: "genesis", name: "Genesis", chapters: 50, testament: "ot", aliases: ["gen", "ge", "gn"] },
  { slug: "exodus", name: "Exodus", chapters: 40, testament: "ot", aliases: ["exod", "exo", "ex"] },
  { slug: "leviticus", name: "Leviticus", chapters: 27, testament: "ot", aliases: ["lev", "le", "lv"] },
  { slug: "numbers", name: "Numbers", chapters: 36, testament: "ot", aliases: ["num", "nu", "nm", "nb"] },
  { slug: "deuteronomy", name: "Deuteronomy", chapters: 34, testament: "ot", aliases: ["deut", "deu", "dt"] },
  { slug: "joshua", name: "Joshua", chapters: 24, testament: "ot", aliases: ["josh", "jos", "jsh"] },
  { slug: "judges", name: "Judges", chapters: 21, testament: "ot", aliases: ["judg", "jdg", "jg", "jdgs"] },
  { slug: "ruth", name: "Ruth", chapters: 4, testament: "ot", aliases: ["rth", "ru"] },
  { slug: "1_samuel", name: "1 Samuel", chapters: 31, testament: "ot", aliases: ["1 sam", "1 sa", "1 sm", "1 s"] },
  { slug: "2_samuel", name: "2 Samuel", chapters: 24, testament: "ot", aliases: ["2 sam", "2 sa", "2 sm", "2 s"] },
  { slug: "1_kings", name: "1 Kings", chapters: 22, testament: "ot", aliases: ["1 kgs", "1 ki", "1 kg", "1 k"] },
  { slug: "2_kings", name: "2 Kings", chapters: 25, testament: "ot", aliases: ["2 kgs", "2 ki", "2 kg", "2 k"] },
  { slug: "1_chronicles", name: "1 Chronicles", chapters: 29, testament: "ot", aliases: ["1 chron", "1 chr", "1 ch"] },
  { slug: "2_chronicles", name: "2 Chronicles", chapters: 36, testament: "ot", aliases: ["2 chron", "2 chr", "2 ch"] },
  { slug: "ezra", name: "Ezra", chapters: 10, testament: "ot", aliases: ["ezr", "ez"] },
  { slug: "nehemiah", name: "Nehemiah", chapters: 13, testament: "ot", aliases: ["neh", "ne"] },
  { slug: "esther", name: "Esther", chapters: 10, testament: "ot", aliases: ["esth", "est", "es"] },
  { slug: "job", name: "Job", chapters: 42, testament: "ot", aliases: ["jb"] },
  { slug: "psalms", name: "Psalms", chapters: 150, testament: "ot", aliases: ["psalm", "ps", "psa", "psm", "pss"] },
  { slug: "proverbs", name: "Proverbs", chapters: 31, testament: "ot", aliases: ["prov", "pro", "prv", "pr"] },
  { slug: "ecclesiastes", name: "Ecclesiastes", chapters: 12, testament: "ot", aliases: ["eccles", "eccle", "eccl", "ecc", "ec", "qoh"] },
  {
    slug: "songs",
    name: "Song of Solomon",
    chapters: 8,
    testament: "ot",
    aliases: ["song of songs", "song", "sos", "so", "sng", "canticles", "canticle of canticles", "cant"],
  },
  { slug: "isaiah", name: "Isaiah", chapters: 66, testament: "ot", aliases: ["isa", "is"] },
  { slug: "jeremiah", name: "Jeremiah", chapters: 52, testament: "ot", aliases: ["jer", "je", "jr"] },
  { slug: "lamentations", name: "Lamentations", chapters: 5, testament: "ot", aliases: ["lam", "la"] },
  { slug: "ezekiel", name: "Ezekiel", chapters: 48, testament: "ot", aliases: ["ezek", "eze", "ezk"] },
  { slug: "daniel", name: "Daniel", chapters: 12, testament: "ot", aliases: ["dan", "da", "dn"] },
  { slug: "hosea", name: "Hosea", chapters: 14, testament: "ot", aliases: ["hos", "ho"] },
  { slug: "joel", name: "Joel", chapters: 3, testament: "ot", aliases: ["joe", "jl"] },
  { slug: "amos", name: "Amos", chapters: 9, testament: "ot", aliases: ["amo", "am"] },
  { slug: "obadiah", name: "Obadiah", chapters: 1, testament: "ot", aliases: ["obad", "oba", "ob"] },
  { slug: "jonah", name: "Jonah", chapters: 4, testament: "ot", aliases: ["jon", "jnh"] },
  { slug: "micah", name: "Micah", chapters: 7, testament: "ot", aliases: ["mic", "mi", "mc"] },
  { slug: "nahum", name: "Nahum", chapters: 3, testament: "ot", aliases: ["nah", "na"] },
  { slug: "habakkuk", name: "Habakkuk", chapters: 3, testament: "ot", aliases: ["hab", "hb"] },
  { slug: "zephaniah", name: "Zephaniah", chapters: 3, testament: "ot", aliases: ["zeph", "zep", "zp"] },
  { slug: "haggai", name: "Haggai", chapters: 2, testament: "ot", aliases: ["hag", "hg"] },
  { slug: "zechariah", name: "Zechariah", chapters: 14, testament: "ot", aliases: ["zech", "zec", "zc"] },
  { slug: "malachi", name: "Malachi", chapters: 4, testament: "ot", aliases: ["mal", "ml"] },

  // New Testament (27 books)
  { slug: "matthew", name: "Matthew", chapters: 28, testament: "nt", aliases: ["matt", "mat", "mt"] },
  { slug: "mark", name: "Mark", chapters: 16, testament: "nt", aliases: ["mrk", "mar", "mk", "mr"] },
  { slug: "luke", name: "Luke", chapters: 24, testament: "nt", aliases: ["luk", "lk"] },
  { slug: "john", name: "John", chapters: 21, testament: "nt", aliases: ["jhn", "joh", "jn"] },
  { slug: "acts", name: "Acts", chapters: 28, testament: "nt", aliases: ["act", "ac", "acts of the apostles"] },
  { slug: "romans", name: "Romans", chapters: 16, testament: "nt", aliases: ["rom", "ro", "rm"] },
  { slug: "1_corinthians", name: "1 Corinthians", chapters: 16, testament: "nt", aliases: ["1 cor", "1 co"] },
  { slug: "2_corinthians", name: "2 Corinthians", chapters: 13, testament: "nt", aliases: ["2 cor", "2 co"] },
  { slug: "galatians", name: "Galatians", chapters: 6, testament: "nt", aliases: ["gal", "ga"] },
  { slug: "ephesians", name: "Ephesians", chapters: 6, testament: "nt", aliases: ["eph", "ephes"] },
  { slug: "philippians", name: "Philippians", chapters: 4, testament: "nt", aliases: ["phil", "php", "pp"] },
  { slug: "colossians", name: "Colossians", chapters: 4, testament: "nt", aliases: ["col", "co"] },
  { slug: "1_thessalonians", name: "1 Thessalonians", chapters: 5, testament: "nt", aliases: ["1 thess", "1 thes", "1 th"] },
  { slug: "2_thessalonians", name: "2 Thessalonians", chapters: 3, testament: "nt", aliases: ["2 thess", "2 thes", "2 th"] },
  { slug: "1_timothy", name: "1 Timothy", chapters: 6, testament: "nt", aliases: ["1 tim", "1 ti"] },
  { slug: "2_timothy", name: "2 Timothy", chapters: 4, testament: "nt", aliases: ["2 tim", "2 ti"] },
  { slug: "titus", name: "Titus", chapters: 3, testament: "nt", aliases: ["tit", "ti"] },
  { slug: "philemon", name: "Philemon", chapters: 1, testament: "nt", aliases: ["philem", "phlm", "phm", "pm"] },
  { slug: "hebrews", name: "Hebrews", chapters: 13, testament: "nt", aliases: ["heb"] },
  { slug: "james", name: "James", chapters: 5, testament: "nt", aliases: ["jas", "jm"] },
  { slug: "1_peter", name: "1 Peter", chapters: 5, testament: "nt", aliases: ["1 pet", "1 pe", "1 pt", "1 p"] },
  { slug: "2_peter", name: "2 Peter", chapters: 3, testament: "nt", aliases: ["2 pet", "2 pe", "2 pt", "2 p"] },
  { slug: "1_john", name: "1 John", chapters: 5, testament: "nt", aliases: ["1 jn", "1 jhn", "1 jo", "1 j"] },
  { slug: "2_john", name: "2 John", chapters: 1, testament: "nt", aliases: ["2 jn", "2 jhn", "2 jo", "2 j"] },
  { slug: "3_john", name: "3 John", chapters: 1, testament: "nt", aliases: ["3 jn", "3 jhn", "3 jo", "3 j"] },
  { slug: "jude", name: "Jude", chapters: 1, testament: "nt", aliases: ["jud", "jd"] },
  { slug: "revelation", name: "Revelation", chapters: 22, testament: "nt", aliases: ["rev", "re", "rv", "revelations", "apocalypse"] },
];

function normalizeBookKey(raw: string): string {
  let key = raw
    .trim()
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\./g, "")
    .replace(/\s+/g, " ");

  key = key
    .replace(/^(?:iii|3rd|third)\s+/, "3 ")
    .replace(/^(?:ii|2nd|second)\s+/, "2 ")
    .replace(/^(?:i|1st|first)\s+/, "1 ")
    .replace(/^([1-3])([a-z])/, "$1 $2");

  return key;
}

const BOOK_LOOKUP = new Map<string, BookMetadata>();
for (const book of BOOKS) {
  BOOK_LOOKUP.set(normalizeBookKey(book.name), book);
  BOOK_LOOKUP.set(normalizeBookKey(book.slug), book);
  for (const alias of book.aliases) {
    BOOK_LOOKUP.set(normalizeBookKey(alias), book);
  }
}

export function lookupBook(input: string): BookMetadata | undefined {
  const key = normalizeBookKey(input);
  if (!key) {
    return undefined;
  }
  return BOOK_LOOKUP.get(key);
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

function requireBook(rawBook: string, originalInput: string): BookMetadata {
  const book = lookupBook(rawBook);
  if (!book) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Unknown book "${rawBook.trim()}" in passage reference "${originalInput}"`,
      {
        help: 'Use a recognized canonical book name such as "John 1:1-5", "1 Cor 13:4-7", or "Jude 4".',
      },
    );
  }
  return book;
}

function validateVerseRange(
  book: BookMetadata,
  chapter: number,
  startVerse: number,
  endVerse: number,
  originalInput: string,
): void {
  if (startVerse < 1) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Verse number must be at least 1 in "${originalInput}"`,
      {
        help: `Use a positive verse number, e.g. "${book.name} ${chapter}:1".`,
      },
    );
  }

  if (endVerse < startVerse) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Verse range "${startVerse}-${endVerse}" is inverted in "${originalInput}"`,
      {
        help: `Use an ascending verse range, e.g. "${book.name} ${chapter}:${endVerse}-${startVerse}".`,
      },
    );
  }
}

const BOOK_PREFIX_PATTERN = "(?:[1-3](?:st|nd|rd)?[\\s_]*)?[A-Za-z][A-Za-z._\\s]*?";

export function parsePassageReference(input: string): PassageReference {
  const trimmed = input.trim().replace(/[–—]/g, "-");
  if (!trimmed) {
    throw new BibleHubError("INVALID_REFERENCE", "Passage reference cannot be empty", {
      help: 'Provide a Scripture passage such as "John 1", "John 1:1", or "John 1:1-5".',
    });
  }

  // Bare single-chapter book name (e.g. "Jude" -> "Jude 1")
  const bareBook = lookupBook(trimmed);
  if (bareBook) {
    if (bareBook.chapters === 1) {
      return {
        bookSlug: bareBook.slug,
        bookName: bareBook.name,
        testament: bareBook.testament,
        chapter: 1,
        canonical: formatCanonicalReference(bareBook.name, 1),
      };
    }
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Missing chapter number for ${bareBook.name} in "${input}"`,
      {
        help: `Specify a chapter, e.g. "${bareBook.name} 1".`,
      },
    );
  }

  // Explicit chapter:verse-chapter:verse range like "John 1:50-2:5" or same-chapter "John 1:1-1:5"
  const crossChapterMatch = trimmed.match(
    new RegExp(`^(${BOOK_PREFIX_PATTERN})\\s+(\\d+)(?::(\\d+))?\\s*-\\s*(\\d+):(\\d+)$`),
  );
  if (crossChapterMatch) {
    const rawBook = crossChapterMatch[1]!.trim();
    const book = requireBook(rawBook, input);
    const startCh = Number.parseInt(crossChapterMatch[2]!, 10);
    const startV =
      crossChapterMatch[3] !== undefined
        ? Number.parseInt(crossChapterMatch[3], 10)
        : undefined;
    const endCh = Number.parseInt(crossChapterMatch[4]!, 10);
    const endV = Number.parseInt(crossChapterMatch[5]!, 10);

    if (startCh !== endCh) {
      throw new BibleHubError(
        "CROSS_CHAPTER_UNSUPPORTED",
        `Cross-chapter passage range "${input}" is not supported`,
        {
          help: `Split the request by chapter, e.g. "${book.name} ${startCh}" and "${book.name} ${endCh}".`,
          details: { book: book.name, start_chapter: startCh, end_chapter: endCh },
        },
      );
    }

    if (startV === undefined) {
      throw new BibleHubError(
        "INVALID_REFERENCE",
        `Invalid passage reference "${input}"`,
        {
          help: `Use a single-chapter Passage such as "${book.name} ${startCh}:1-${endV}".`,
        },
      );
    }

    if (startCh < 1 || startCh > book.chapters) {
      throw new BibleHubError(
        "INVALID_REFERENCE",
        `Chapter ${startCh} is out of range for ${book.name} (1-${book.chapters})`,
        {
          help: `Choose a chapter between 1 and ${book.chapters}, e.g. "${book.name} 1".`,
        },
      );
    }

    validateVerseRange(book, startCh, startV, endV, input);
    return {
      bookSlug: book.slug,
      bookName: book.name,
      testament: book.testament,
      chapter: startCh,
      startVerse: startV,
      endVerse: endV,
      canonical: formatCanonicalReference(book.name, startCh, startV, endV),
    };
  }

  // Bare numeric range like "Genesis 1-2" (cross-chapter) OR "Philemon 12-16" / "Jude 1-5" (single-chapter verse range)
  const bareRangeMatch = trimmed.match(
    new RegExp(`^(${BOOK_PREFIX_PATTERN})\\s+(\\d+)\\s*-\\s*(\\d+)$`),
  );
  if (bareRangeMatch) {
    const rawBook = bareRangeMatch[1]!.trim();
    const book = requireBook(rawBook, input);
    const firstNum = Number.parseInt(bareRangeMatch[2]!, 10);
    const secondNum = Number.parseInt(bareRangeMatch[3]!, 10);

    if (book.chapters === 1) {
      validateVerseRange(book, 1, firstNum, secondNum, input);
      return {
        bookSlug: book.slug,
        bookName: book.name,
        testament: book.testament,
        chapter: 1,
        startVerse: firstNum,
        endVerse: secondNum,
        canonical: formatCanonicalReference(book.name, 1, firstNum, secondNum),
      };
    }

    throw new BibleHubError(
      "CROSS_CHAPTER_UNSUPPORTED",
      `Cross-chapter passage range "${input}" is not supported`,
      {
        help: `Split the request by chapter, e.g. "${book.name} ${firstNum}" and "${book.name} ${secondNum}".`,
        details: { book: book.name, start_chapter: firstNum, end_chapter: secondNum },
      },
    );
  }

  const match = trimmed.match(
    new RegExp(`^(${BOOK_PREFIX_PATTERN})\\s+(\\d+)(?::(\\d+)(?:\\s*-\\s*(\\d+))?)?$`),
  );
  if (!match) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Invalid passage reference "${input}"`,
      {
        help: 'Use a single-chapter reference such as "John 1", "John 1:1", "John 1:1-5", or "Jude 4".',
      },
    );
  }

  const rawBook = match[1]!;
  const book = requireBook(rawBook, input);
  const firstNum = Number.parseInt(match[2]!, 10);
  const explicitStartVerse =
    match[3] !== undefined ? Number.parseInt(match[3], 10) : undefined;
  const explicitEndVerse =
    match[4] !== undefined
      ? Number.parseInt(match[4], 10)
      : explicitStartVerse;

  // Single-chapter shorthand: "Jude 4" -> Jude 1:4, while "Jude 1" -> Jude 1 (whole chapter)
  if (book.chapters === 1 && explicitStartVerse === undefined && firstNum > 1) {
    return {
      bookSlug: book.slug,
      bookName: book.name,
      testament: book.testament,
      chapter: 1,
      startVerse: firstNum,
      endVerse: firstNum,
      canonical: formatCanonicalReference(book.name, 1, firstNum, firstNum),
    };
  }

  const chapter = firstNum;
  if (chapter < 1 || chapter > book.chapters) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Chapter ${chapter} is out of range for ${book.name} (1-${book.chapters})`,
      {
        help: `Choose a chapter between 1 and ${book.chapters}, e.g. "${book.name} 1".`,
      },
    );
  }

  if (explicitStartVerse !== undefined && explicitEndVerse !== undefined) {
    validateVerseRange(book, chapter, explicitStartVerse, explicitEndVerse, input);
  }

  return {
    bookSlug: book.slug,
    bookName: book.name,
    testament: book.testament,
    chapter,
    ...(explicitStartVerse !== undefined
      ? { startVerse: explicitStartVerse, endVerse: explicitEndVerse }
      : {}),
    canonical: formatCanonicalReference(
      book.name,
      chapter,
      explicitStartVerse,
      explicitEndVerse,
    ),
  };
}
