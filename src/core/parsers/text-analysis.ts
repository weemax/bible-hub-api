import * as cheerio from "cheerio";
import type { Cheerio, CheerioAPI } from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { BibleHubError } from "../errors.js";
import type { CriticalTextEdition } from "../types.js";

const ORIGINAL_TEXT_SELECTOR = "span.greek, span.heb, span.hebrew, span.aramaic";
const TEXTS_HEADING_RE = /^(?:Greek|Hebrew)\s+Texts$/i;
const GREEK_NT_PREFIX_RE = /^.*?\bGreek\s+NT:\s*/i;
const VERSE_REF_PREFIX_RE = /^(?:[1-3]\s+)?[A-Za-z][A-Za-z\s]*\s+\d+:\d+\s+/;

function normalizeWhitespace(raw: string): string {
  return raw.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function cleanEditionName(raw: string): string {
  let name = normalizeWhitespace(raw);
  if (GREEK_NT_PREFIX_RE.test(name)) {
    name = name.replace(GREEK_NT_PREFIX_RE, "");
  } else if (VERSE_REF_PREFIX_RE.test(name)) {
    name = name.replace(VERSE_REF_PREFIX_RE, "");
  }
  return name.trim();
}

function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function extractEditionSlug(href: string | undefined, fallbackName: string): string {
  if (href) {
    const trimmed = href.trim();
    if (trimmed.startsWith("//") || /^https?:\/\//i.test(trimmed)) {
      try {
        const parsed = new URL(
          trimmed.startsWith("//") ? `https:${trimmed}` : trimmed,
        );
        const firstLabel = parsed.hostname.split(".")[0]?.toLowerCase();
        if (firstLabel && firstLabel !== "www" && firstLabel !== "biblehub") {
          return firstLabel;
        }
        const pathMatch = parsed.pathname.match(/^\/([^/]+)\//);
        if (pathMatch?.[1]) {
          return pathMatch[1].toLowerCase();
        }
      } catch {
        // Fall through to fallback slugify
      }
    } else {
      const pathMatch = trimmed.match(/^\/([^/]+)\//);
      if (pathMatch?.[1]) {
        return pathMatch[1].toLowerCase();
      }
    }
  }
  return slugifyName(fallbackName);
}

function extractTextFromElement($el: Cheerio<AnyNode>): string {
  if ($el.is(ORIGINAL_TEXT_SELECTOR)) {
    return normalizeWhitespace($el.text());
  }
  const nested = $el.find(ORIGINAL_TEXT_SELECTOR).first();
  if (nested.length > 0) {
    return normalizeWhitespace(nested.text());
  }
  return "";
}

function readLabel($label: Cheerio<AnyNode>): { slug: string; name: string } | null {
  const $link = $label.find("a").first();
  const rawName = $link.length > 0 ? $link.text() : $label.text();
  const name = cleanEditionName(rawName);
  if (!name) {
    return null;
  }
  const slug = extractEditionSlug($link.attr("href"), name);
  return { slug, name };
}

function collectFromChildElements(
  $: CheerioAPI,
  elements: Element[],
  editions: CriticalTextEdition[],
  seenSlugs: Set<string>,
): void {
  const pushEdition = (slug: string, name: string, text: string) => {
    if (!name || !text || seenSlugs.has(slug)) {
      return;
    }
    seenSlugs.add(slug);
    editions.push({ slug, name, text });
  };

  let pendingLabel: { slug: string; name: string } | null = null;

  for (const el of elements) {
    const $el = $(el);
    const tag = el.tagName.toLowerCase();

    if ($el.hasClass("vheading") || $el.hasClass("vheading2") || $el.hasClass("jmp")) {
      break;
    }

    if (tag === "br") {
      continue;
    }

    if (tag === "span" && $el.hasClass("versiontext")) {
      pendingLabel = readLabel($el);
      continue;
    }

    if (pendingLabel !== null) {
      const text = extractTextFromElement($el);
      if (text) {
        pushEdition(pendingLabel.slug, pendingLabel.name, text);
        pendingLabel = null;
        continue;
      }
      pendingLabel = null;
    }

    if (tag === "p") {
      const $label = $el.find("span.versiontext").first();
      if ($label.length > 0) {
        const label = readLabel($label);
        const text = extractTextFromElement($el);
        if (label && text) {
          pushEdition(label.slug, label.name, text);
        }
      }
      continue;
    }

    if (tag === "div") {
      const childElements = $el
        .children()
        .toArray()
        .filter((node): node is Element => node.type === "tag");
      if (childElements.length > 0 && $el.find("span.versiontext").length > 0) {
        collectFromChildElements($, childElements, editions, seenSlugs);
      }
    }
  }
}

export function parseTextAnalysisHtml(
  html: string,
  contextLabel = "text analysis verse",
): CriticalTextEdition[] {
  const $ = cheerio.load(html);
  const container = $("#leftbox .padleft").first();

  if (container.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Could not locate text analysis container while parsing ${contextLabel}`,
      {
        help: "BibleHub returned unexpected HTML without a text analysis container.",
      },
    );
  }

  const heading = container
    .find(".vheading, .vheading2")
    .filter((_, el) => TEXTS_HEADING_RE.test(normalizeWhitespace($(el).text())))
    .first();

  if (heading.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Could not locate Greek Texts or Hebrew Texts section while parsing ${contextLabel}`,
      {
        help: "The fetched BibleHub text analysis page did not contain critical original-language editions.",
      },
    );
  }

  const followingElements: Element[] = [];
  let cursor = heading.next();
  while (cursor.length > 0) {
    if (
      cursor.hasClass("vheading") ||
      cursor.hasClass("vheading2") ||
      cursor.hasClass("jmp")
    ) {
      break;
    }
    const node = cursor.get(0);
    if (node && node.type === "tag") {
      followingElements.push(node);
    }
    cursor = cursor.next();
  }

  const editions: CriticalTextEdition[] = [];
  const seenSlugs = new Set<string>();
  collectFromChildElements($, followingElements, editions, seenSlugs);

  if (editions.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Parsed zero critical original-language editions for ${contextLabel}`,
      {
        help: "The fetched BibleHub text analysis page did not contain readable original-language editions.",
      },
    );
  }

  return editions;
}
