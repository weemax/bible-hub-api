import { load, type Cheerio, type CheerioAPI } from "cheerio";
import type { AnyNode } from "domhandler";
import { BibleHubError } from "../errors.js";
import { lookupBook } from "../reference.js";
import type { ConcordanceOccurrence } from "../types.js";

export interface ParsedConcordance {
  totalOccurrences: number;
  word?: string;
  transliteration?: string;
  occurrences: ConcordanceOccurrence[];
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function parseHeaderMetadata(
  $: CheerioAPI,
): { totalOccurrences?: number; word?: string; transliteration?: string } {
  const encycHeading = normalizeWhitespace(
    $("#leftbox .padleft .encycheading").first().text(),
  );
  const titleText = normalizeWhitespace($("title").first().text());
  const source = encycHeading || titleText;

  let totalOccurrences: number | undefined;
  const countMatch = source.match(/[—–-]+\s*([\d,]+)\s+Occurrences?/i);
  if (countMatch) {
    const parsed = Number.parseInt(countMatch[1]!.replace(/,/g, ""), 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      totalOccurrences = parsed;
    }
  }

  let word: string | undefined;
  let transliteration: string | undefined;
  const wordMatch = source.match(
    /Strong's\s+(?:Greek|Hebrew):\s*\d+[a-z]?\.\s*(.+?)\s*\(([^)]+)\)\s*[—–-]/i,
  );
  if (wordMatch) {
    const candidateWord = normalizeWhitespace(wordMatch[1]!);
    const candidateTranslit = normalizeWhitespace(wordMatch[2]!);
    if (candidateWord) {
      word = candidateWord;
    }
    if (candidateTranslit) {
      transliteration = candidateTranslit;
    }
  }

  return { totalOccurrences, word, transliteration };
}

function extractBookSlug(href: string, reference: string): string | undefined {
  const hrefMatch = href.match(/^\/text\/([^/]+)\//i);
  if (hrefMatch) {
    const rawSlug = hrefMatch[1]!.toLowerCase();
    return lookupBook(rawSlug)?.slug ?? rawSlug;
  }
  const refBookMatch = reference.match(/^(.+?)\s+\d+:\d+/);
  if (refBookMatch) {
    return lookupBook(refBookMatch[1]!)?.slug;
  }
  return undefined;
}

function splitParagraphLines($: CheerioAPI, $p: Cheerio<AnyNode>): string[] {
  const lines: string[] = [];
  let current = "";

  $p.contents().each((_, node) => {
    if (node.type === "tag" && node.name.toLowerCase() === "br") {
      const normalized = normalizeWhitespace(current);
      if (normalized) {
        lines.push(normalized);
      }
      current = "";
      return;
    }
    current += $(node).text();
  });

  const trailing = normalizeWhitespace(current);
  if (trailing) {
    lines.push(trailing);
  }

  return lines;
}

export function parseConcordanceHtml(
  html: string,
  contextLabel: string,
): ParsedConcordance {
  const $ = load(html);
  const { totalOccurrences, word, transliteration } = parseHeaderMetadata($);

  const $container = $("#leftbox > .padleft").first();
  const $paragraphs =
    $container.length > 0
      ? $container.children("p")
      : $("#leftbox .padleft p");

  const occurrences: ConcordanceOccurrence[] = [];

  $paragraphs.each((_, el) => {
    const $p = $(el);
    const $refAnchor = $p.find('b > a[href^="/text/"]').first();
    if ($refAnchor.length === 0) {
      return;
    }

    const reference = normalizeWhitespace($refAnchor.text());
    const href = $refAnchor.attr("href") ?? "";
    const book = extractBookSlug(href, reference);
    if (!reference || !book) {
      return;
    }

    const $morphAnchor = $p.find('b > a[href="/abbrev.htm"]').first();
    const morphology =
      $morphAnchor.length > 0
        ? normalizeWhitespace($morphAnchor.text()) || undefined
        : undefined;

    const lines = splitParagraphLines($, $p);
    let original: string | undefined;
    let nas: string | undefined;
    let kjv: string | undefined;
    let intExcerpt: string | undefined;

    for (const line of lines.slice(1)) {
      if (/^(?:GRK|HEB):/i.test(line)) {
        const value = normalizeWhitespace(line.replace(/^(?:GRK|HEB):/i, ""));
        if (value) {
          original = value;
        }
      } else if (/^NAS:/i.test(line)) {
        const value = normalizeWhitespace(line.replace(/^NAS:/i, ""));
        if (value) {
          nas = value;
        }
      } else if (/^KJV:/i.test(line)) {
        const value = normalizeWhitespace(line.replace(/^KJV:/i, ""));
        if (value) {
          kjv = value;
        }
      } else if (/^INT:/i.test(line)) {
        const value = normalizeWhitespace(line.replace(/^INT:/i, ""));
        if (value) {
          intExcerpt = value;
        }
      }
    }

    if (!original) {
      return;
    }

    occurrences.push({
      reference,
      book,
      ...(morphology !== undefined ? { morphology } : {}),
      original,
      ...(nas !== undefined ? { nas } : {}),
      ...(kjv !== undefined ? { kjv } : {}),
      ...(intExcerpt !== undefined ? { int: intExcerpt } : {}),
    });
  });

  if (occurrences.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Could not parse any concordance occurrences for ${contextLabel}`,
      {
        help: "The BibleHub concordance page returned no parseable occurrence rows; retry with --refresh or verify the Strong's Number.",
      },
    );
  }

  return {
    totalOccurrences: totalOccurrences ?? occurrences.length,
    ...(word !== undefined ? { word } : {}),
    ...(transliteration !== undefined ? { transliteration } : {}),
    occurrences,
  };
}
