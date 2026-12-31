import { ANALYZE_INCLUDE_VIEWS, parseAnalyzeIncludes } from "../core/analyze.js";
import type { BibleHubError } from "../core/errors.js";
import { LEXICON_SECTIONS } from "../core/lexicon.js";
import { lookupBook } from "../core/reference.js";
import type {
  ConcordanceEntry,
  LexiconEntry,
  PassageAnalysis,
} from "../core/types.js";

function resolveAnalyzeMcpTarget(passage: string): string {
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

export function formatMcpLexiconHelp(entry: LexiconEntry): LexiconEntry {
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
      `Call define_strongs with strongs: "${entry.base_entry}" for full ${scholarlyName} and Topical Lexicon content.`,
    );
  }

  let anyTruncated = false;
  if (entry.lexicon?.truncated) {
    anyTruncated = true;
    hints.push(
      `Call define_strongs with strongs: "${entry.strongs}" and section: "lexicon" for full ${entry.lexicon.source} (${entry.lexicon.total_chars} chars).`,
    );
  }

  if (entry.topical_lexicon?.truncated) {
    anyTruncated = true;
    hints.push(
      `Call define_strongs with strongs: "${entry.strongs}" and section: "topical" for full Topical Lexicon (${entry.topical_lexicon.total_chars} chars).`,
    );
  }

  if (anyTruncated) {
    hints.push(
      `Call define_strongs with strongs: "${entry.strongs}" and full: true for the complete untruncated Lexicon Entry.`,
    );
  }

  return hints.length > 0 ? { ...entry, help: hints } : entry;
}

export function formatMcpPassageAnalysisHelp(
  analysis: PassageAnalysis,
  options: {
    include?: string | readonly string[];
    define?: boolean;
  } = {},
): PassageAnalysis {
  const definitions = analysis.definitions?.map(formatMcpLexiconHelp);

  let help = analysis.help;
  if (help !== undefined) {
    const target = resolveAnalyzeMcpTarget(analysis.passage);
    const includedViews =
      options.include !== undefined ? parseAnalyzeIncludes(options.include) : [];
    const includePart =
      includedViews.length > 0
        ? `, include: [${includedViews.map((v) => `"${v}"`).join(", ")}]`
        : "";
    const definePart = options.define ? ", define: true" : "";

    if (analysis.word !== undefined && analysis.matched_tokens === 0) {
      help = analysis.truncated
        ? `Showing first ${analysis.verses_returned} of ${analysis.total_verses} verses. Call analyze_verse with passage: "${target}"${includePart}, word: "<term>"${definePart} using one of the available glosses or transliterations above, or pass full: true to search all ${analysis.total_verses} verses.`
        : `Call analyze_verse with passage: "${target}"${includePart}, word: "<term>"${definePart} using one of the available glosses or transliterations above, or omit word to view all Interlinear Tokens.`;
    } else if (analysis.truncated) {
      const wordPart =
        analysis.word !== undefined ? `, word: "${analysis.word}"` : "";
      help = `Showing first ${analysis.verses_returned} of ${analysis.total_verses} verses. Call analyze_verse with passage: "${target}"${includePart}${wordPart}${definePart}, full: true to analyze all ${analysis.total_verses} verses.`;
    }
  }

  return {
    ...analysis,
    ...(definitions !== undefined ? { definitions } : {}),
    ...(help !== undefined ? { help } : {}),
  };
}

export function formatMcpConcordanceHelp(
  entry: ConcordanceEntry,
): ConcordanceEntry {
  if (entry.help === undefined) {
    return entry;
  }

  const bookArg = entry.book ? `, book: "${entry.book_name ?? entry.book}"` : "";
  const matchedCount = entry.filtered_occurrences ?? entry.available_occurrences;
  const remaining = matchedCount - (entry.offset + entry.returned);

  let help = entry.help;
  if (entry.book && entry.filtered_occurrences === 0) {
    help = `Call list_occurrences with strongs: "${entry.strongs}" (without book) to view occurrences across all books (${entry.total_occurrences} total).`;
  } else if (entry.returned === 0 && entry.offset > 0) {
    help = `Call list_occurrences with strongs: "${entry.strongs}"${bookArg}, offset: 0, limit: ${entry.limit} to view from the beginning.`;
  } else if (remaining > 0) {
    const nextOffset = entry.offset + entry.returned;
    help = `Call list_occurrences with strongs: "${entry.strongs}"${bookArg}, offset: ${nextOffset}, limit: ${entry.limit} for the next page (${remaining} more available).`;
  }

  return { ...entry, help };
}

export function formatMcpErrorHelp(err: BibleHubError): string | undefined {
  const details = err.details;

  switch (err.code) {
    case "TRANSLATION_UNSUPPORTED": {
      const passage =
        typeof details?.["passage"] === "string"
          ? details["passage"]
          : "<passage>";
      return `Call read_passage with passage: "${passage}" and a full-Bible translation such as translation: "bsb".`;
    }

    case "INVALID_INCLUDE":
      return `Valid include values for analyze_verse: ${ANALYZE_INCLUDE_VIEWS.join(", ")} (array or comma-separated string, e.g. ["text", "lexicon"]).`;

    case "INVALID_SECTION":
      return `Valid sections for define_strongs: ${LEXICON_SECTIONS.join(", ")} (single value, array, or comma-separated string).`;

    case "INVALID_ARGUMENT": {
      const reason = details?.["reason"];
      if (reason === "define_requires_word") {
        return "Pass a word filter alongside define: true in analyze_verse, or call define_strongs with a specific Strong's Number.";
      }
      if (reason === "empty_word") {
        return 'Pass a non-empty word filter to analyze_verse, e.g. word: "Word".';
      }
      if (details?.["field"] === "limit") {
        return "Pass a positive integer for limit in list_occurrences (e.g. limit: 25).";
      }
      if (details?.["field"] === "offset") {
        return "Pass a non-negative integer for offset in list_occurrences (e.g. offset: 0).";
      }
      return err.help;
    }

    case "INVALID_REFERENCE": {
      if (details?.["reason"] === "parallel_requires_single_verse") {
        const exampleVerse =
          typeof details?.["example_verse"] === "string"
            ? details["example_verse"]
            : "John 1:1";
        return `Call read_passage with a single verse and parallel: true, e.g. passage: "${exampleVerse}", parallel: true.`;
      }
      return err.help;
    }

    default:
      return err.help;
  }
}
