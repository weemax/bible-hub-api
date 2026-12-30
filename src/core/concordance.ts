import { BibleHubError } from "./errors.js";
import { createPageFetcher } from "./http.js";
import { parseConcordanceHtml } from "./parsers/concordance.js";
import { type BookMetadata, lookupBook } from "./reference.js";
import { parseStrongsNumber } from "./strongs.js";
import type { ConcordanceEntry, ListOccurrencesOptions } from "./types.js";

export const DEFAULT_OCCURRENCES_LIMIT = 25;
export const DEFAULT_OCCURRENCES_OFFSET = 0;

function formatBookFlag(book: BookMetadata): string {
  return book.slug.includes("_") ? ` --book "${book.name}"` : ` --book ${book.slug}`;
}

export async function listOccurrences(
  strongsInput: string,
  options: ListOccurrencesOptions = {},
): Promise<ConcordanceEntry> {
  const strongs = parseStrongsNumber(strongsInput);

  const limit = options.limit ?? DEFAULT_OCCURRENCES_LIMIT;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Invalid --limit value "${String(options.limit)}": limit must be a positive integer`,
      {
        help: `Specify a positive integer for --limit, e.g. \`biblehub occurrences ${strongs.canonical} --limit 25\`.`,
      },
    );
  }

  const offset = options.offset ?? DEFAULT_OCCURRENCES_OFFSET;
  if (!Number.isInteger(offset) || offset < 0) {
    throw new BibleHubError(
      "INVALID_REFERENCE",
      `Invalid --offset value "${String(options.offset)}": offset must be a non-negative integer`,
      {
        help: `Specify a non-negative integer for --offset, e.g. \`biblehub occurrences ${strongs.canonical} --offset 0\`.`,
      },
    );
  }

  let bookFilter: BookMetadata | undefined;
  if (options.book !== undefined) {
    bookFilter = lookupBook(options.book);
    if (!bookFilter) {
      throw new BibleHubError(
        "INVALID_REFERENCE",
        `Unknown book "${options.book}" for --book filter`,
        {
          help: `Use a recognized canonical book name or abbreviation such as --book john or --book "1 cor".`,
        },
      );
    }
  }

  const baseCanonical = `${strongs.language === "greek" ? "G" : "H"}${strongs.number}`;
  const path = `/${strongs.language}/strongs_${strongs.number}.htm`;
  const fetcher = createPageFetcher(options);
  const result = await fetcher.fetchHtml(path, { refresh: options.refresh });

  if (result.status === 404 || result.html === null) {
    throw new BibleHubError(
      "PASSAGE_NOT_FOUND",
      `Concordance entry for ${baseCanonical} was not found on BibleHub`,
      {
        help: `Verify the Strong's Number "${strongs.canonical}" and retry, e.g. \`biblehub occurrences G3056\` or \`biblehub occurrences H7225\`.`,
        details: { strongs: baseCanonical, path },
      },
    );
  }

  const parsed = parseConcordanceHtml(result.html, baseCanonical);
  const totalOccurrences = parsed.totalOccurrences;
  const availableOccurrences = parsed.occurrences.length;

  const matched = bookFilter
    ? parsed.occurrences.filter((item) => item.book === bookFilter.slug)
    : parsed.occurrences;

  const slice = matched.slice(offset, offset + limit);

  const notes: string[] = [];
  if (strongs.suffix !== undefined) {
    notes.push(
      `BibleHub indexes concordance occurrences under base Strong's Number ${baseCanonical} (homograph sub-entry ${strongs.canonical} shares the base concordance page).`,
    );
  }
  if (availableOccurrences < totalOccurrences) {
    notes.push(
      `BibleHub lists the first ${availableOccurrences} of ${totalOccurrences} total biblical occurrences on this page.`,
    );
  }

  let message: string | undefined;
  let help: string | undefined;

  const bookFlag = bookFilter ? formatBookFlag(bookFilter) : "";
  const remaining = matched.length - (offset + slice.length);

  if (bookFilter && matched.length === 0) {
    message =
      availableOccurrences < totalOccurrences
        ? `0 occurrences of ${baseCanonical} found in ${bookFilter.name} within the ${availableOccurrences} listed occurrences (${totalOccurrences} total occurrences across the Bible).`
        : `0 occurrences of ${baseCanonical} found in ${bookFilter.name} (${totalOccurrences} total occurrences across the Bible).`;
    help = `Run \`biblehub occurrences ${baseCanonical}\` to view occurrences across all books (${totalOccurrences} total).`;
  } else if (slice.length === 0 && offset > 0) {
    message = bookFilter
      ? `0 occurrences returned at offset ${offset} in ${bookFilter.name} (${matched.length} occurrences in ${bookFilter.name}, ${totalOccurrences} total across the Bible).`
      : `0 occurrences returned at offset ${offset} (${availableOccurrences} available of ${totalOccurrences} total occurrences across the Bible).`;
    help = `Run \`biblehub occurrences ${baseCanonical}${bookFlag} --offset 0 --limit ${limit}\` to view from the beginning.`;
  } else if (remaining > 0) {
    const nextOffset = offset + slice.length;
    help = `Run \`biblehub occurrences ${baseCanonical}${bookFlag} --offset ${nextOffset} --limit ${limit}\` for the next page (${remaining} more available).`;
  }

  return {
    strongs: baseCanonical,
    language: strongs.language,
    ...(parsed.word !== undefined ? { word: parsed.word } : {}),
    ...(parsed.transliteration !== undefined
      ? { transliteration: parsed.transliteration }
      : {}),
    total_occurrences: totalOccurrences,
    available_occurrences: availableOccurrences,
    ...(bookFilter
      ? {
          book: bookFilter.slug,
          book_name: bookFilter.name,
          filtered_occurrences: matched.length,
        }
      : {}),
    offset,
    limit,
    returned: slice.length,
    occurrences: slice,
    ...(message !== undefined ? { message } : {}),
    ...(notes.length > 0 ? { note: notes.join(" ") } : {}),
    ...(help !== undefined ? { help } : {}),
  };
}
