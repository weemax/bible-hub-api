import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { BibleHubError } from "../errors.js";
import type { ParsedStrongsNumber } from "../strongs.js";
import type {
  LexicalSummary,
  LexiconEntry,
  NasExhaustiveConcordance,
  NasTranslationCount,
  ScholarlyLexiconSection,
  ScholarlyLexiconSource,
  TopicalLexiconSection,
} from "../types.js";

interface RawSection {
  heading: string;
  html: string;
}

function getClassList(el: Element): string[] {
  const raw = el.attribs?.["class"];
  if (!raw) return [];
  return raw.trim().split(/\s+/);
}

function hasAnyClass(el: Element, classes: readonly string[]): boolean {
  const list = getClassList(el);
  return classes.some((cls) => list.includes(cls));
}

function normalizeInlineWhitespace(text: string): string {
  return text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function extractRichText(fragmentHtml: string): string {
  const $ = cheerio.load(`<div id="biblehub-fragment-root">${fragmentHtml}</div>`);
  const root = $("#biblehub-fragment-root");

  root.find("iframe, script, style, img").remove();
  root.find("br").replaceWith("\n");
  root.find("p, div").each((_, el) => {
    $(el).prepend("\n\n");
    $(el).append("\n\n");
  });

  const rawText = root.text().replace(/\u00a0/g, " ");
  const lines = rawText
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim());

  const output: string[] = [];
  let lastWasBlank = false;

  for (const line of lines) {
    if (line.length === 0) {
      if (output.length > 0 && !lastWasBlank) {
        output.push("");
        lastWasBlank = true;
      }
    } else {
      output.push(line);
      lastWasBlank = false;
    }
  }

  while (output.length > 0 && output[output.length - 1] === "") {
    output.pop();
  }

  return output.join("\n");
}

function assignSummaryField(
  summary: LexicalSummary,
  label: string,
  value: string,
): void {
  const cleaned = normalizeInlineWhitespace(value);
  if (!cleaned) return;

  switch (label) {
    case "original word":
      summary.original_word = cleaned;
      break;
    case "part of speech":
      summary.part_of_speech = cleaned;
      break;
    case "transliteration":
      summary.transliteration = cleaned;
      break;
    case "pronunciation":
      summary.pronunciation = cleaned;
      break;
    case "phonetic spelling":
      summary.phonetic_spelling = cleaned;
      break;
    case "kjv":
      summary.kjv = cleaned;
      break;
    case "nasb":
      summary.nasb = cleaned;
      break;
    case "word origin":
      summary.word_origin = cleaned;
      break;
    case "definition":
      summary.definition = cleaned;
      break;
    default:
      break;
  }
}

function parseSummarySection(fragmentHtml: string): LexicalSummary | undefined {
  const $ = cheerio.load(`<div id="biblehub-summary-root">${fragmentHtml}</div>`);
  const root = $("#biblehub-summary-root");
  root.find("iframe, script, style").remove();

  const summary: LexicalSummary = {};

  const titleText = normalizeInlineWhitespace(root.find("span.toptitle2").first().text());
  if (titleText) {
    summary.title = titleText;
  }

  // Full Lexical Summary places labels inside a <p>; homograph Strong's Concordance places them directly in root.
  const firstParagraph = root.children("p").first();
  const fieldContainer = firstParagraph.length > 0 ? firstParagraph : root;

  let currentLabel: string | null = null;
  let currentBuffer = "";
  const extraDefinitionLines: string[] = [];

  const flushCurrent = () => {
    if (currentLabel !== null) {
      assignSummaryField(summary, currentLabel, currentBuffer);
      currentLabel = null;
      currentBuffer = "";
    } else {
      const trimmed = normalizeInlineWhitespace(currentBuffer);
      if (trimmed) {
        extraDefinitionLines.push(trimmed);
      }
      currentBuffer = "";
    }
  };

  for (const node of fieldContainer.contents().toArray()) {
    if (node.type === "text") {
      currentBuffer += node.data;
      continue;
    }

    if (node.type !== "tag") {
      continue;
    }

    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    // Skip the title wrapper when iterating root directly (homograph layout).
    if (tag === "div" && $(el).find("span.toptitle2").length > 0) {
      continue;
    }

    if (tag === "br") {
      flushCurrent();
      continue;
    }

    if (tag === "span" && hasAnyClass(el, ["tophdg"])) {
      flushCurrent();
      currentLabel = normalizeInlineWhitespace($(el).text())
        .replace(/:+$/, "")
        .toLowerCase();
      continue;
    }

    currentBuffer += $(el).text();
  }

  flushCurrent();

  if (extraDefinitionLines.length > 0) {
    const joined = extraDefinitionLines.join("\n");
    summary.definition = summary.definition
      ? `${summary.definition}\n${joined}`
      : joined;
  }

  return Object.keys(summary).length > 0 ? summary : undefined;
}

function parseNasTranslationCounts(raw: string): NasTranslationCount[] {
  const cleaned = normalizeInlineWhitespace(raw).replace(/\.\s*$/, "");
  if (!cleaned) {
    return [];
  }

  const parts = cleaned.split(/(?<=\(\d+\))\s*,\s*/);
  const counts: NasTranslationCount[] = [];

  for (const part of parts) {
    const match = /^(.+?)\s*\((\d+)\)$/.exec(part.trim());
    if (!match) {
      continue;
    }
    const rendering = match[1]!.trim();
    const count = Number.parseInt(match[2]!, 10);
    if (rendering.length > 0 && Number.isFinite(count)) {
      counts.push({ rendering, count });
    }
  }

  return counts;
}

function parseNasSection(
  fragmentHtml: string,
): NasExhaustiveConcordance | undefined {
  const $ = cheerio.load(`<div id="biblehub-nas-root">${fragmentHtml}</div>`);
  const root = $("#biblehub-nas-root");
  root.find("iframe, script, style").remove();

  let currentHeading: string | null = null;
  let currentBuffer = "";
  const buckets = new Map<string, string>();

  const flush = () => {
    if (currentHeading !== null) {
      const value = normalizeInlineWhitespace(currentBuffer);
      if (value) {
        buckets.set(currentHeading, value);
      }
    }
    currentBuffer = "";
  };

  for (const node of root.contents().toArray()) {
    if (node.type === "text") {
      currentBuffer += node.data;
      continue;
    }

    if (node.type !== "tag") {
      continue;
    }

    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (tag === "span" && hasAnyClass(el, ["hdg"])) {
      flush();
      currentHeading = normalizeInlineWhitespace($(el).text()).toLowerCase();
      continue;
    }

    if (tag === "br") {
      currentBuffer += " ";
      continue;
    }

    currentBuffer += $(el).text();
  }

  flush();

  const wordOrigin = buckets.get("word origin");
  const definition = buckets.get("definition");
  const translationsRaw = buckets.get("nasb translation");
  const translations = translationsRaw
    ? parseNasTranslationCounts(translationsRaw)
    : [];

  if (!wordOrigin && !definition && translations.length === 0) {
    return undefined;
  }

  return {
    ...(wordOrigin ? { word_origin: wordOrigin } : {}),
    ...(definition ? { definition } : {}),
    translations,
  };
}

function parseFormsSection(fragmentHtml: string): string[] | undefined {
  const $ = cheerio.load(`<div id="biblehub-forms-root">${fragmentHtml}</div>`);
  const root = $("#biblehub-forms-root");
  root.find("iframe, script, style").remove();
  const text = normalizeInlineWhitespace(root.text());
  if (!text) {
    return undefined;
  }
  const tokens = text.split(/\s+/).filter((token) => token.length > 0);
  return tokens.length > 0 ? tokens : undefined;
}

function collectRawSections($: cheerio.CheerioAPI): RawSection[] {
  const container = $("#leftbox > .padleft").first();
  if (container.length === 0) {
    return [];
  }

  const sections: RawSection[] = [];
  let current: RawSection | null = null;

  for (const node of container.contents().toArray()) {
    if (
      node.type === "tag" &&
      hasAnyClass(node as Element, ["vheading", "vheading2"])
    ) {
      const heading = normalizeInlineWhitespace($(node).text());
      current = { heading, html: "" };
      sections.push(current);
      continue;
    }

    if (current) {
      current.html += $.html(node as AnyNode);
    }
  }

  return sections;
}

export function parseLexiconHtml(
  html: string,
  strongs: ParsedStrongsNumber,
): LexiconEntry {
  const $ = cheerio.load(html);
  const rawSections = collectRawSections($);

  if (rawSections.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Could not locate lexicon sections while parsing ${strongs.canonical}`,
      {
        help: "BibleHub returned unexpected HTML without a lexicon container.",
        details: { strongs: strongs.canonical },
      },
    );
  }

  const baseEntry =
    strongs.suffix !== undefined
      ? `${strongs.language === "greek" ? "G" : "H"}${strongs.number}`
      : undefined;

  const entry: LexiconEntry = {
    strongs: strongs.canonical,
    language: strongs.language,
    ...(baseEntry !== undefined ? { base_entry: baseEntry } : {}),
  };

  let recognizedCount = 0;

  for (const section of rawSections) {
    const normalizedHeading = section.heading.toLowerCase();

    if (normalizedHeading === "links") {
      continue;
    }

    if (
      normalizedHeading === "lexical summary" ||
      normalizedHeading === "strong's concordance"
    ) {
      const summary = parseSummarySection(section.html);
      if (summary) {
        entry.summary = summary;
        recognizedCount += 1;
      }
      continue;
    }

    if (normalizedHeading === "strong's exhaustive concordance") {
      const text = extractRichText(section.html);
      if (text) {
        entry.strongs_concordance = text;
        recognizedCount += 1;
      }
      continue;
    }

    if (normalizedHeading === "helps word-studies") {
      const text = extractRichText(section.html);
      if (text) {
        entry.helps_word_studies = text;
        recognizedCount += 1;
      }
      continue;
    }

    if (normalizedHeading === "nas exhaustive concordance") {
      const nas = parseNasSection(section.html);
      if (nas) {
        entry.nas_concordance = nas;
        recognizedCount += 1;
      }
      continue;
    }

    if (
      normalizedHeading === "thayer's greek lexicon" ||
      normalizedHeading === "brown-driver-briggs"
    ) {
      const text = extractRichText(section.html);
      if (text) {
        const source: ScholarlyLexiconSource =
          normalizedHeading === "thayer's greek lexicon"
            ? "Thayer's Greek Lexicon"
            : "Brown-Driver-Briggs";
        const lexiconSection: ScholarlyLexiconSection = {
          source,
          text,
          total_chars: text.length,
        };
        entry.lexicon = lexiconSection;
        recognizedCount += 1;
      }
      continue;
    }

    if (normalizedHeading === "topical lexicon") {
      const text = extractRichText(section.html);
      if (text) {
        const topicalSection: TopicalLexiconSection = {
          text,
          total_chars: text.length,
        };
        entry.topical_lexicon = topicalSection;
        recognizedCount += 1;
      }
      continue;
    }

    if (normalizedHeading === "forms and transliterations") {
      const forms = parseFormsSection(section.html);
      if (forms) {
        entry.forms_and_transliterations = forms;
        recognizedCount += 1;
      }
      continue;
    }
  }

  if (recognizedCount === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Parsed zero lexicon sections for ${strongs.canonical}`,
      {
        help: "The fetched BibleHub page did not contain readable Lexicon Entry sections.",
        details: { strongs: strongs.canonical },
      },
    );
  }

  return entry;
}
