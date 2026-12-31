import { ANALYZE_INCLUDE_VIEWS, parseAnalyzeIncludes } from "../core/analyze.js";
import type { BibleHubError } from "../core/errors.js";
import { LEXICON_SECTIONS } from "../core/lexicon.js";
import { lookupBook } from "../core/reference.js";
import type {
  ConcordanceEntry,
  LexiconEntry,
  PassageAnalysis,
} from "../core/types.js";

function resolveAnalyzeCliTarget(passage: string): string {
  if (!passage.includes(":")) {
    const match = passage.match(/^(.+?)\s+1$/);
    if (match) {
      const book = lookupBook(match[1]!);
      if (book?.chapters === 1) {
        return book.name;
      }
    }
  }
  return passage;
}

function formatBookFlag(bookSlug: string, bookName?: string): string {
  if (bookSlug.includes("_")) {
    return ` --book "${bookName ?? bookSlug}"`;
  }
  return ` --book ${bookSlug}`;
}

export function formatCliLexiconHelp(entry: LexiconEntry): LexiconEntry {
  if (!entry.help || entry.help.length === 0) {
    return entry;
  }

  const hints: string[] = [];

  if (entry.base_entry) {
    const scholarlyName =
      entry.language === "greek"
        ? "Thayer's Greek Lexicon"
        : "Brown-Driver-Briggs";
    hints.push(
      `Run \`biblehub define ${entry.base_entry}\` for full ${scholarlyName} and Topical Lexicon content`,
    );
  }

  let anyTruncated = false;
  if (entry.lexicon?.truncated) {
    anyTruncated = true;
    hints.push(
      `Run \`biblehub define ${entry.strongs} --section lexicon\` for full ${entry.lexicon.source} (${entry.lexicon.total_chars} chars)`,
    );
  }

  if (entry.topical_lexicon?.truncated) {
    anyTruncated = true;
    hints.push(
      `Run \`biblehub define ${entry.strongs} --section topical\` for full Topical Lexicon (${entry.topical_lexicon.total_chars} chars)`,
    );
  }

  if (anyTruncated) {
    hints.push(
      `Run \`biblehub define ${entry.strongs} --full\` for the complete untruncated Lexicon Entry`,
    );
  }

  return hints.length > 0 ? { ...entry, help: hints } : entry;
}

export function formatCliPassageAnalysisHelp(
  analysis: PassageAnalysis,
  options: {
    include?: string | readonly string[];
    define?: boolean;
  } = {},
): PassageAnalysis {
  const definitions = analysis.definitions?.map(formatCliLexiconHelp);

  let help = analysis.help;
  if (help !== undefined) {
    const cliTarget = resolveAnalyzeCliTarget(analysis.passage);
    const includedViews =
      options.include !== undefined ? parseAnalyzeIncludes(options.include) : [];
    const includeFlagSuffix =
      includedViews.length > 0 ? ` --include ${includedViews.join(",")}` : "";
    const defineFlagSuffix = options.define ? " --define" : "";

    if (analysis.word !== undefined && analysis.matched_tokens === 0) {
      help = analysis.truncated
        ? `Showing first ${analysis.verses_returned} of ${analysis.total_verses} verses. Retry with \`biblehub analyze "${cliTarget}"${includeFlagSuffix} --word "<term>"${defineFlagSuffix}\` using one of the available glosses or transliterations above, or run \`biblehub analyze "${cliTarget}"${includeFlagSuffix} --word "${analysis.word}"${defineFlagSuffix} --full\` to search all ${analysis.total_verses} verses.`
        : `Retry with \`biblehub analyze "${cliTarget}"${includeFlagSuffix} --word "<term>"${defineFlagSuffix}\` using one of the available glosses or transliterations above, or omit --word to view all Interlinear Tokens.`;
    } else if (analysis.truncated) {
      const wordFlagSuffix =
        analysis.word !== undefined ? ` --word "${analysis.word}"` : "";
      help = `Showing first ${analysis.verses_returned} of ${analysis.total_verses} verses. Run \`biblehub analyze "${cliTarget}"${includeFlagSuffix}${wordFlagSuffix}${defineFlagSuffix} --full\` to analyze all ${analysis.total_verses} verses.`;
    }
  }

  return {
    ...analysis,
    ...(definitions !== undefined ? { definitions } : {}),
    ...(help !== undefined ? { help } : {}),
  };
}

export function formatCliConcordanceHelp(
  entry: ConcordanceEntry,
): ConcordanceEntry {
  if (entry.help === undefined) {
    return entry;
  }

  const bookFlag = entry.book ? formatBookFlag(entry.book, entry.book_name) : "";
  const matchedCount = entry.filtered_occurrences ?? entry.available_occurrences;
  const remaining = matchedCount - (entry.offset + entry.returned);

  let help = entry.help;
  if (entry.book && entry.filtered_occurrences === 0) {
    help = `Run \`biblehub occurrences ${entry.strongs}\` to view occurrences across all books (${entry.total_occurrences} total).`;
  } else if (entry.returned === 0 && entry.offset > 0) {
    help = `Run \`biblehub occurrences ${entry.strongs}${bookFlag} --offset 0 --limit ${entry.limit}\` to view from the beginning.`;
  } else if (remaining > 0) {
    const nextOffset = entry.offset + entry.returned;
    help = `Run \`biblehub occurrences ${entry.strongs}${bookFlag} --offset ${nextOffset} --limit ${entry.limit}\` for the next page (${remaining} more available).`;
  }

  return { ...entry, help };
}

export function formatCliError(err: BibleHubError): {
  message: string;
  help?: string;
} {
  const details = err.details;
  let message = err.message;
  let help = err.help;

  switch (err.code) {
    case "UNKNOWN_TRANSLATION":
      help =
        "Run `biblehub translations` to list supported slugs and aliases (e.g. bsb, niv, esv, nasb, nasb95, kjv, nlt).";
      break;

    case "TRANSLATION_UNSUPPORTED": {
      const passage =
        typeof details?.["passage"] === "string"
          ? details["passage"]
          : "<passage>";
      help = `Choose a full-Bible Translation instead, e.g. \`biblehub read "${passage}" --translation bsb\`.`;
      break;
    }

    case "INVALID_INCLUDE":
      help = `Valid --include values: ${ANALYZE_INCLUDE_VIEWS.join(", ")} (comma-separated or repeated flags allowed, e.g. \`biblehub analyze "John 1:1" --include text,lexicon\`).`;
      break;

    case "INVALID_SECTION":
      help = `Valid sections: ${LEXICON_SECTIONS.join(", ")} (comma-separated or repeated flags allowed, e.g. \`biblehub define G3056 --section lexicon\`).`;
      break;

    case "INVALID_ARGUMENT": {
      const reason = details?.["reason"];
      const target =
        typeof details?.["target"] === "string"
          ? details["target"]
          : "John 1:1";
      if (reason === "define_requires_word") {
        message = '--define requires --word "<term>"';
        help = `Specify a word filter alongside --define, e.g. \`biblehub analyze "${target}" --word "<term>" --define\`, or run \`biblehub define <strongs>\` for a specific Strong's Number.`;
      } else if (reason === "empty_word") {
        message = "--word must be a non-empty search term";
        help = `Provide an English gloss, transliteration, or Greek/Hebrew word, e.g. \`biblehub analyze "${target}" --word "Word"\`.`;
      } else if (details?.["field"] === "limit") {
        const strongs =
          typeof details?.["strongs"] === "string"
            ? details["strongs"]
            : "G3056";
        help = `Specify a positive integer for --limit, e.g. \`biblehub occurrences ${strongs} --limit 25\`.`;
      } else if (details?.["field"] === "offset") {
        const strongs =
          typeof details?.["strongs"] === "string"
            ? details["strongs"]
            : "G3056";
        help = `Specify a non-negative integer for --offset, e.g. \`biblehub occurrences ${strongs} --offset 0\`.`;
      }
      break;
    }

    case "INVALID_REFERENCE": {
      if (details?.["reason"] === "parallel_requires_single_verse") {
        const exampleVerse =
          typeof details?.["example_verse"] === "string"
            ? details["example_verse"]
            : "John 1:1";
        help = `Specify a single verse for --parallel, e.g. \`biblehub read "${exampleVerse}" --parallel\`.`;
      }
      break;
    }

    case "CROSS_CHAPTER_UNSUPPORTED": {
      const book = details?.["book"];
      const startCh = details?.["start_chapter"];
      const endCh = details?.["end_chapter"];
      if (
        typeof book === "string" &&
        typeof startCh === "number" &&
        typeof endCh === "number"
      ) {
        help = `Split the request by chapter, e.g. \`biblehub read "${book} ${startCh}"\` and \`biblehub read "${book} ${endCh}"\`.`;
      }
      break;
    }

    default:
      break;
  }

  return { message, ...(help !== undefined ? { help } : {}) };
}
