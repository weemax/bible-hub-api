import * as cheerio from "cheerio";
import { BibleHubError } from "../errors.js";
import type { InterlinearLanguage, InterlinearToken } from "../types.js";
import { extractStrongsFromHref, normalizeWhitespace } from "./dom-utils.js";

export interface ParsedInterlinearToken extends InterlinearToken {
  transliterationSlug?: string;
}

export interface ParsedInterlinearVerse {
  language: InterlinearLanguage;
  tokens: ParsedInterlinearToken[];
}

const TRANSLIT_SLUG_HREF_RE = /(?:^|\/)(?:greek|hebrew)\/([a-z_]+?)_(\d+[a-z]?)\.htm$/i;

function normalizeMorphologyCode(raw: string): string {
  return normalizeWhitespace(raw).replace(/\u2011/g, "-");
}

function extractTranslitSlug(href: string | undefined): string | undefined {
  if (!href) {
    return undefined;
  }
  const match = href.trim().match(TRANSLIT_SLUG_HREF_RE);
  if (!match) {
    return undefined;
  }
  const slug = match[1]!.replace(/_/g, "").toLowerCase();
  return slug.length > 0 ? slug : undefined;
}

function isMorphologyHref(href: string | undefined): boolean {
  if (!href) {
    return false;
  }
  const normalized = href.trim().toLowerCase();
  return (
    normalized.startsWith("/grammar/") ||
    normalized.includes("/grammar/") ||
    normalized === "/hebrewparse.htm" ||
    normalized.endsWith("/hebrewparse.htm")
  );
}

export function parseInterlinearHtml(
  html: string,
  contextLabel = "Verse Analysis",
): ParsedInterlinearVerse {
  const $ = cheerio.load(html);
  const container = $("#leftbox .padleft").first();

  if (container.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Could not locate Verse Analysis content while parsing ${contextLabel}`,
      {
        help: "BibleHub returned unexpected HTML without a Verse Analysis container.",
      },
    );
  }

  const tables = container.find("table.tablefloat, table.tablefloatheb");
  if (tables.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Parsed zero Interlinear Tokens for ${contextLabel}`,
      {
        help: "The fetched BibleHub Verse Analysis HTML did not contain readable Interlinear Tokens.",
      },
    );
  }

  let detectedLanguage: InterlinearLanguage = "greek";
  const tokens: ParsedInterlinearToken[] = [];

  tables.each((index, tableEl) => {
    const $table = $(tableEl);
    const isHebrew = $table.hasClass("tablefloatheb");
    if (index === 0) {
      detectedLanguage = isHebrew ? "hebrew" : "greek";
    }

    const surface = normalizeWhitespace(
      (isHebrew ? $table.find("span.hebrew") : $table.find("span.greek"))
        .first()
        .text(),
    );
    const $translitSpan = $table.find("span.translit").first();
    const transliteration = normalizeWhitespace($translitSpan.text());
    const transliterationSlug = extractTranslitSlug(
      $translitSpan.find("a").first().attr("href"),
    );
    const gloss = normalizeWhitespace($table.find("span.eng").first().text());

    let strongs = "";
    let morphology = "";
    let morphologyDescription = "";

    $table.find("a").each((_, anchorEl) => {
      const $a = $(anchorEl);
      const href = $a.attr("href");

      if (!strongs) {
        const extracted = extractStrongsFromHref(href);
        if (extracted) {
          strongs = extracted;
          return;
        }
      }

      if (!morphology && isMorphologyHref(href)) {
        morphology = normalizeMorphologyCode($a.text());
        morphologyDescription = normalizeWhitespace($a.attr("title") ?? "");
      }
    });

    if (!surface && !transliteration && !gloss && !strongs) {
      return;
    }

    tokens.push({
      strongs,
      surface,
      transliteration,
      ...(transliterationSlug !== undefined ? { transliterationSlug } : {}),
      gloss,
      morphology,
      morphology_description: morphologyDescription,
    });
  });

  if (tokens.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Parsed zero Interlinear Tokens for ${contextLabel}`,
      {
        help: "The fetched BibleHub Verse Analysis HTML did not contain readable Interlinear Tokens.",
      },
    );
  }

  return {
    language: detectedLanguage,
    tokens,
  };
}

export function toPublicInterlinearToken(
  parsed: ParsedInterlinearToken,
): InterlinearToken {
  return {
    strongs: parsed.strongs,
    surface: parsed.surface,
    transliteration: parsed.transliteration,
    gloss: parsed.gloss,
    morphology: parsed.morphology,
    morphology_description: parsed.morphology_description,
  };
}
