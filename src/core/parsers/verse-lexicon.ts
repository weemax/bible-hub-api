import * as cheerio from "cheerio";
import type { CheerioAPI } from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { BibleHubError } from "../errors.js";
import type {
  KjvLexiconEntry,
  NasbLexiconRow,
  VerseLexicon,
} from "../types.js";

const STRONGS_HREF_RE = /\/(greek|hebrew)\/(\d+[a-z]?)\.htm$/i;
const KJV_HEADING_RE = /^KJV\s+Lexicon$/i;
const OT_ITSPAN_RE = /^(.+?)\s*\(([^)]+)\)\s*$/;

function normalizeWhitespace(raw: string): string {
  return raw.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function extractStrongsFromHref(href: string | undefined): string | undefined {
  if (!href) {
    return undefined;
  }
  const match = href.trim().match(STRONGS_HREF_RE);
  if (!match) {
    return undefined;
  }
  const prefix = match[1]!.toLowerCase() === "greek" ? "G" : "H";
  const numberAndSuffix = match[2]!.toLowerCase();
  return `${prefix}${numberAndSuffix}`;
}

function stripSurroundingParens(raw: string): string {
  const trimmed = normalizeWhitespace(raw);
  if (trimmed.startsWith("(") && trimmed.endsWith(")")) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseNasbTable($: CheerioAPI): NasbLexiconRow[] {
  const rows: NasbLexiconRow[] = [];
  const $table = $("#par table.maintext").first();
  if ($table.length === 0) {
    return rows;
  }

  $table.find("tr").each((_, trEl) => {
    const $tr = $(trEl);
    if ($tr.find("td.top").length > 0) {
      return;
    }

    const phrase = normalizeWhitespace($tr.find("td.eng").first().text());
    const $origCell = $tr.find("td.greek2, td.hebrew2").first();
    const $strongsCell = $tr.find("td.strongsnt").first();
    const $originCell = $tr.find("td.eng3").first();

    if ($origCell.length === 0 && $strongsCell.length === 0) {
      return;
    }

    const transliteration = stripSurroundingParens(
      $origCell.find("span.translit").first().text(),
    );
    const $origClone = $origCell.clone();
    $origClone.find("span.translit").remove();
    const original = normalizeWhitespace($origClone.text());

    const strongs =
      extractStrongsFromHref($strongsCell.find("a[href]").first().attr("href")) ??
      "";
    const gloss = normalizeWhitespace(
      $strongsCell.find("span.eng2").first().text(),
    );

    const origin = normalizeWhitespace($originCell.text());
    const originStrongs = extractStrongsFromHref(
      $originCell.find("a[href]").first().attr("href"),
    );

    if (!phrase && !original && !strongs) {
      return;
    }

    rows.push({
      phrase,
      original,
      transliteration,
      strongs,
      gloss,
      origin,
      ...(originStrongs !== undefined ? { origin_strongs: originStrongs } : {}),
    });
  });

  return rows;
}

function parseGreekKjvChunk(
  $: CheerioAPI,
  nodes: AnyNode[],
): KjvLexiconEntry | null {
  const boldTexts: string[] = [];
  const italicTexts: string[] = [];
  let definitionParts: string[] = [];
  let seenSecondItalic = false;

  for (const node of nodes) {
    if (node.type === "tag") {
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      const $el = $(el);

      if (tag === "span" && $el.hasClass("grkboldspan")) {
        boldTexts.push(normalizeWhitespace($el.text()));
        continue;
      }

      if (tag === "span" && $el.hasClass("grkitspan")) {
        italicTexts.push(normalizeWhitespace($el.text()));
        if (italicTexts.length >= 2) {
          seenSecondItalic = true;
        }
        continue;
      }

      if (tag === "br") {
        continue;
      }

      if (seenSecondItalic) {
        definitionParts.push($el.text());
      }
      continue;
    }

    if (node.type === "text" && seenSecondItalic) {
      definitionParts.push(node.data);
    }
  }

  const original = boldTexts[0] ?? "";
  const morphology = italicTexts[0] ?? "";
  const transliteration = boldTexts[1] ?? "";
  const phonetic = (italicTexts[1] ?? "").replace(/:+$/, "").trim();
  const definition = normalizeWhitespace(definitionParts.join(" "));

  if (!original && !transliteration && !definition) {
    return null;
  }

  return {
    ...(original ? { original } : {}),
    ...(morphology ? { morphology } : {}),
    transliteration,
    ...(phonetic ? { phonetic } : {}),
    definition,
  };
}

function parseHebrewKjvChunk(
  $: CheerioAPI,
  nodes: AnyNode[],
): KjvLexiconEntry[] {
  const entries: KjvLexiconEntry[] = [];
  let phrase = "";
  let currentTranslit = "";
  let currentPhonetic: string | undefined;
  let definitionParts: string[] = [];
  let hasActiveEntry = false;

  const flush = () => {
    if (!hasActiveEntry) {
      return;
    }
    const definition = normalizeWhitespace(definitionParts.join(" "));
    if (currentTranslit || definition) {
      entries.push({
        ...(phrase ? { phrase } : {}),
        transliteration: currentTranslit,
        ...(currentPhonetic ? { phonetic: currentPhonetic } : {}),
        definition,
      });
    }
    currentTranslit = "";
    currentPhonetic = undefined;
    definitionParts = [];
    hasActiveEntry = false;
  };

  for (const node of nodes) {
    if (node.type === "tag") {
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      const $el = $(el);

      if (tag === "span" && $el.hasClass("boldspan")) {
        phrase = normalizeWhitespace($el.text());
        continue;
      }

      if (tag === "span" && $el.hasClass("itspan")) {
        flush();
        const rawIt = normalizeWhitespace($el.text());
        const match = rawIt.match(OT_ITSPAN_RE);
        if (match) {
          currentTranslit = normalizeWhitespace(match[1]!);
          currentPhonetic = normalizeWhitespace(match[2]!);
        } else {
          currentTranslit = rawIt;
          currentPhonetic = undefined;
        }
        hasActiveEntry = true;
        continue;
      }

      if (tag === "br") {
        continue;
      }

      if (hasActiveEntry) {
        definitionParts.push($el.text());
      }
      continue;
    }

    if (node.type === "text" && hasActiveEntry) {
      definitionParts.push(node.data);
    }
  }

  flush();
  return entries;
}

function parseKjvLexicon($: CheerioAPI): KjvLexiconEntry[] {
  const $padcom = $("#leftbox .padcom").first();
  if ($padcom.length === 0) {
    return [];
  }

  const contents = $padcom.contents().toArray();
  let startIndex = -1;
  for (let i = 0; i < contents.length; i++) {
    const node = contents[i]!;
    if (node.type === "tag") {
      const $el = $(node);
      if (
        ($el.hasClass("vheading") || $el.hasClass("vheading2")) &&
        KJV_HEADING_RE.test(normalizeWhitespace($el.text()))
      ) {
        startIndex = i + 1;
        break;
      }
    }
  }

  if (startIndex === -1) {
    return [];
  }

  const chunks: AnyNode[][] = [];
  let currentChunk: AnyNode[] = [];

  for (let i = startIndex; i < contents.length; i++) {
    const node = contents[i]!;
    if (node.type === "tag") {
      const el = node as Element;
      const $el = $(el);
      if ($el.hasClass("vheading") || $el.hasClass("vheading2")) {
        break;
      }
      if (el.tagName.toLowerCase() === "hr") {
        if (currentChunk.length > 0) {
          chunks.push(currentChunk);
          currentChunk = [];
        }
        continue;
      }
    }
    currentChunk.push(node);
  }
  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  const entries: KjvLexiconEntry[] = [];
  for (const chunk of chunks) {
    const isGreek = chunk.some(
      (node) =>
        node.type === "tag" &&
        ($(node).hasClass("grkboldspan") || $(node).hasClass("grkitspan")),
    );

    if (isGreek) {
      const entry = parseGreekKjvChunk($, chunk);
      if (entry) {
        entries.push(entry);
      }
    } else {
      entries.push(...parseHebrewKjvChunk($, chunk));
    }
  }

  return entries;
}

export function parseVerseLexiconHtml(
  html: string,
  contextLabel = "verse lexicon",
): VerseLexicon {
  const $ = cheerio.load(html);
  const nasb = parseNasbTable($);
  const kjv = parseKjvLexicon($);

  if (nasb.length === 0 && kjv.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Parsed zero NASB or KJV lexicon entries for ${contextLabel}`,
      {
        help: "The fetched BibleHub verse lexicon page did not contain readable NASB or KJV lexicon tables.",
      },
    );
  }

  return { nasb, kjv };
}
