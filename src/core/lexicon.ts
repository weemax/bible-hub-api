import { BibleHubError } from "./errors.js";
import { createPageFetcher } from "./http.js";
import { parseLexiconHtml } from "./parsers/lexicon.js";
import { parseStrongsNumber } from "./strongs.js";
import type {
  DefineStrongsOptions,
  LexiconEntry,
  LexiconSectionName,
} from "./types.js";

export const DEFAULT_LEXICON_TRUNCATION_CHARS = 1000;

export const LEXICON_SECTIONS: readonly LexiconSectionName[] = [
  "summary",
  "strongs",
  "helps",
  "nas",
  "lexicon",
  "topical",
  "all",
] as const;

const VALID_SECTION_SET = new Set<string>(LEXICON_SECTIONS);

export function parseLexiconSections(
  input: string | readonly string[],
): LexiconSectionName[] {
  const rawItems = typeof input === "string" ? input.split(",") : input.flatMap((part) => part.split(","));

  if (rawItems.length === 0) {
    throw new BibleHubError(
      "INVALID_SECTION",
      "Lexicon section list cannot be empty",
      {
        help: `Valid sections: ${LEXICON_SECTIONS.join(", ")} (comma-separated allowed, e.g. \`biblehub define G3056 --section lexicon\`).`,
        details: { input, valid_sections: [...LEXICON_SECTIONS] },
      },
    );
  }

  const parsed: LexiconSectionName[] = [];
  const seen = new Set<LexiconSectionName>();
  const invalid: string[] = [];

  for (const raw of rawItems) {
    const normalized = raw.trim().toLowerCase();
    if (!normalized || !VALID_SECTION_SET.has(normalized)) {
      invalid.push(raw.trim() || "(empty)");
      continue;
    }
    const section = normalized as LexiconSectionName;
    if (!seen.has(section)) {
      seen.add(section);
      parsed.push(section);
    }
  }

  if (invalid.length > 0 || parsed.length === 0) {
    const invalidDesc = invalid.map((s) => `"${s}"`).join(", ");
    throw new BibleHubError(
      "INVALID_SECTION",
      `Invalid lexicon section${invalid.length > 1 ? "s" : ""}: ${invalidDesc}`,
      {
        help: `Valid sections: ${LEXICON_SECTIONS.join(", ")} (comma-separated allowed, e.g. \`biblehub define G3056 --section lexicon\`).`,
        details: { input, invalid, valid_sections: [...LEXICON_SECTIONS] },
      },
    );
  }

  return parsed;
}

function getAvailableSections(entry: LexiconEntry): LexiconSectionName[] {
  const available: LexiconSectionName[] = [];
  if (entry.summary) available.push("summary");
  if (entry.strongs_concordance) available.push("strongs");
  if (entry.helps_word_studies) available.push("helps");
  if (entry.nas_concordance) available.push("nas");
  if (entry.lexicon) available.push("lexicon");
  if (entry.topical_lexicon) available.push("topical");
  return available;
}

function filterLexiconSections(
  entry: LexiconEntry,
  requested: readonly LexiconSectionName[],
): LexiconEntry {
  if (requested.includes("all")) {
    return entry;
  }

  const filtered: LexiconEntry = {
    strongs: entry.strongs,
    language: entry.language,
    ...(entry.base_entry ? { base_entry: entry.base_entry } : {}),
  };

  const missing: LexiconSectionName[] = [];

  for (const section of requested) {
    switch (section) {
      case "summary":
        if (entry.summary) {
          filtered.summary = entry.summary;
        } else {
          missing.push("summary");
        }
        break;
      case "strongs":
        if (entry.strongs_concordance) {
          filtered.strongs_concordance = entry.strongs_concordance;
        } else {
          missing.push("strongs");
        }
        break;
      case "helps":
        if (entry.helps_word_studies) {
          filtered.helps_word_studies = entry.helps_word_studies;
        } else {
          missing.push("helps");
        }
        break;
      case "nas":
        if (entry.nas_concordance) {
          filtered.nas_concordance = entry.nas_concordance;
        } else {
          missing.push("nas");
        }
        break;
      case "lexicon":
        if (entry.lexicon) {
          filtered.lexicon = entry.lexicon;
        } else {
          missing.push("lexicon");
        }
        break;
      case "topical":
        if (entry.topical_lexicon) {
          filtered.topical_lexicon = entry.topical_lexicon;
        } else {
          missing.push("topical");
        }
        break;
      default:
        break;
    }
  }

  if (missing.length > 0) {
    const available = getAvailableSections(entry);
    const availableSummary =
      available.length > 0
        ? ` Available sections: ${available.join(", ")}.`
        : "";
    filtered.note = `Requested section${missing.length > 1 ? "s" : ""} not present on ${entry.strongs}: ${missing.join(", ")}.${availableSummary}`;
  }

  if (entry.help && entry.help.length > 0) {
    filtered.help = [...entry.help];
  }

  return filtered;
}

function truncateSectionText(
  text: string,
  maxChars: number,
): { text: string; truncated: boolean } {
  if (text.length <= maxChars) {
    return { text, truncated: false };
  }

  const target = Math.max(1, maxChars - 3);
  let slice = text.slice(0, target);

  let cutIndex = -1;
  for (let i = slice.length - 1; i >= 0; i--) {
    if (/\s/.test(slice[i]!)) {
      cutIndex = i;
      break;
    }
  }

  if (cutIndex >= Math.floor(target * 0.7)) {
    slice = slice.slice(0, cutIndex);
  }

  slice = slice.trimEnd();
  return { text: `${slice}...`, truncated: true };
}

function applyDefaultTruncation(entry: LexiconEntry): LexiconEntry {
  const helpHints: string[] = [];
  let anyTruncated = false;

  if (entry.lexicon) {
    const truncated = truncateSectionText(
      entry.lexicon.text,
      DEFAULT_LEXICON_TRUNCATION_CHARS,
    );
    if (truncated.truncated) {
      entry.lexicon = {
        ...entry.lexicon,
        text: truncated.text,
        truncated: true,
      };
      anyTruncated = true;
      helpHints.push(
        `Run \`biblehub define ${entry.strongs} --section lexicon\` for full ${entry.lexicon.source} (${entry.lexicon.total_chars} chars)`,
      );
    }
  }

  if (entry.topical_lexicon) {
    const truncated = truncateSectionText(
      entry.topical_lexicon.text,
      DEFAULT_LEXICON_TRUNCATION_CHARS,
    );
    if (truncated.truncated) {
      entry.topical_lexicon = {
        ...entry.topical_lexicon,
        text: truncated.text,
        truncated: true,
      };
      anyTruncated = true;
      helpHints.push(
        `Run \`biblehub define ${entry.strongs} --section topical\` for full Topical Lexicon (${entry.topical_lexicon.total_chars} chars)`,
      );
    }
  }

  if (anyTruncated) {
    helpHints.push(
      `Run \`biblehub define ${entry.strongs} --full\` for the complete untruncated Lexicon Entry`,
    );
  }

  if (helpHints.length > 0) {
    entry.help = entry.help ? [...entry.help, ...helpHints] : helpHints;
  }

  return entry;
}

function attachHomographHint(entry: LexiconEntry): void {
  if (!entry.base_entry) {
    return;
  }

  const scholarlyName =
    entry.language === "greek"
      ? "Thayer's Greek Lexicon"
      : "Brown-Driver-Briggs";
  const hint = `Run \`biblehub define ${entry.base_entry}\` for full ${scholarlyName} and Topical Lexicon content`;
  entry.help = entry.help ? [...entry.help, hint] : [hint];
}

export async function defineStrongs(
  strongsInput: string,
  options: DefineStrongsOptions = {},
): Promise<LexiconEntry> {
  const strongs = parseStrongsNumber(strongsInput);
  const requestedSections =
    options.section !== undefined
      ? parseLexiconSections(options.section)
      : undefined;

  const fetcher = createPageFetcher(options);

  const result = await fetcher.fetchHtml(strongs.urlPath, {
    refresh: options.refresh,
  });

  if (result.status === 404 || result.html === null) {
    throw new BibleHubError(
      "STRONGS_NOT_FOUND",
      `Strong's Number ${strongs.canonical} was not found on BibleHub`,
      {
        help: `Verify the Strong's Number (Greek G1–G5624, Hebrew/Aramaic H1–H8674) and retry, e.g. \`biblehub define G3056\` or \`biblehub define H7225\`.`,
        details: { strongs: strongs.canonical, path: strongs.urlPath },
      },
    );
  }

  const entry = parseLexiconHtml(result.html, strongs);
  attachHomographHint(entry);

  if (requestedSections !== undefined) {
    return filterLexiconSections(entry, requestedSections);
  }

  if (options.full) {
    return entry;
  }

  return applyDefaultTruncation(entry);
}
