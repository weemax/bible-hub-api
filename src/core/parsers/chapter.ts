import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { BibleHubError } from "../errors.js";
import type {
  PassageFootnote,
  PassageHeading,
  PassageVerse,
} from "../types.js";

export interface ParsedChapter {
  headings: PassageHeading[];
  verses: PassageVerse[];
  footnotes: PassageFootnote[];
}

const HEADING_CLASSES = new Set([
  "hdg",
  "pshdg",
  "sectionhead",
  "heading",
]);

const INLINE_FOOTNOTE_CLASSES = new Set([
  "fn",
  "nivfootnote",
  "footnote",
]);

const BLOCK_TAGS = new Set(["p", "div", "br"]);

function getClassList(el: Element): string[] {
  const raw = el.attribs?.["class"];
  if (!raw) return [];
  return raw.trim().split(/\s+/);
}

function hasAnyClass(el: Element, set: ReadonlySet<string>): boolean {
  for (const cls of getClassList(el)) {
    if (set.has(cls)) return true;
  }
  return false;
}

function hasClass(el: Element, cls: string): boolean {
  return getClassList(el).includes(cls);
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function extractHeadingText($: cheerio.CheerioAPI, el: Element): string {
  const clone = $(el).clone();
  clone.find(".cross, .reftext").remove();
  return normalizeWhitespace(clone.text());
}

function parseVerseNumber(raw: string): number | null {
  const cleaned = raw.replace(/[\[\]\s]/g, "");
  if (!/^\d+$/.test(cleaned)) {
    return null;
  }
  const num = Number.parseInt(cleaned, 10);
  return num > 0 ? num : null;
}

function isFootnoteBoundary(el: Element): boolean {
  const id = el.attribs?.["id"];
  if (id === "fnlink") return true;
  if (hasClass(el, "mainfootnotes")) return true;
  const tag = el.tagName.toLowerCase();
  if (tag === "hr") return true;
  if (tag === "a") {
    const name = el.attribs?.["name"]?.toLowerCase();
    if (name === "fn" || name === "footnotes") {
      return true;
    }
  }
  return false;
}

function parseBsbFootnotes(
  $: cheerio.CheerioAPI,
  container: cheerio.Cheerio<AnyNode>,
): PassageFootnote[] {
  const fnRoot = container.find("#fnlink").first();
  if (fnRoot.length === 0) {
    return [];
  }

  const footnotes: PassageFootnote[] = [];
  let currentVerse: number | null = null;
  let currentMarker: string | null = null;
  let buffer = "";

  const flush = () => {
    if (currentVerse !== null && currentMarker !== null) {
      const text = normalizeWhitespace(buffer);
      if (text.length > 0) {
        footnotes.push({
          verse: currentVerse,
          marker: currentMarker,
          text,
        });
      }
    }
    currentVerse = null;
    currentMarker = null;
    buffer = "";
  };

  for (const node of fnRoot.contents().toArray()) {
    if (node.type === "text") {
      if (currentVerse !== null && currentMarker !== null) {
        buffer += node.data;
      }
      continue;
    }

    if (node.type !== "tag") {
      continue;
    }

    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (tag === "br") {
      flush();
      continue;
    }

    if (hasClass(el, "fnverse")) {
      if (currentVerse !== null && currentMarker !== null && buffer.trim()) {
        flush();
      }
      const num = parseVerseNumber($(el).text());
      if (num !== null) {
        currentVerse = num;
      }
      continue;
    }

    if (hasClass(el, "footnotesbot") || hasClass(el, "nivfootnotesbot")) {
      currentMarker = normalizeWhitespace($(el).text()).replace(/^\[|\]$/g, "");
      continue;
    }

    if (currentVerse !== null && currentMarker !== null) {
      if (hasClass(el, "fnv")) {
        buffer += `${$(el).text()} `;
      } else {
        buffer += $(el).text();
      }
    }
  }

  flush();
  return footnotes;
}

export function parseChapterHtml(
  html: string,
  contextLabel = "chapter",
): ParsedChapter {
  const $ = cheerio.load(html);

  let root = $("#leftbox .chap").first();
  if (root.length === 0) {
    root = $("#leftbox .padleft").first();
  }

  if (root.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Could not locate chapter content while parsing ${contextLabel}`,
      {
        help: "BibleHub returned unexpected HTML without a chapter container.",
      },
    );
  }

  const headings: PassageHeading[] = [];
  const pendingHeadings: string[] = [];
  const verses: PassageVerse[] = [];

  let currentVerseNum: number | null = null;
  let currentVerseText = "";
  let stopped = false;

  const flushVerse = () => {
    if (currentVerseNum !== null) {
      const cleaned = normalizeWhitespace(currentVerseText);
      if (cleaned.length > 0) {
        verses.push({ verse: currentVerseNum, text: cleaned });
      }
    }
    currentVerseNum = null;
    currentVerseText = "";
  };

  const startVerse = (verseNum: number) => {
    flushVerse();
    if (pendingHeadings.length > 0) {
      for (const headingText of pendingHeadings) {
        headings.push({ before_verse: verseNum, text: headingText });
      }
      pendingHeadings.length = 0;
    }
    currentVerseNum = verseNum;
    currentVerseText = "";
  };

  const walk = (node: AnyNode) => {
    if (stopped) return;

    if (node.type === "text") {
      if (currentVerseNum !== null) {
        currentVerseText += node.data;
      }
      return;
    }

    if (node.type !== "tag") {
      return;
    }

    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (isFootnoteBoundary(el)) {
      stopped = true;
      return;
    }

    if (hasClass(el, "vheading") || hasClass(el, "cross")) {
      return;
    }

    if (hasAnyClass(el, INLINE_FOOTNOTE_CLASSES)) {
      return;
    }

    if (tag === "p" && hasAnyClass(el, HEADING_CLASSES)) {
      flushVerse();
      const headingText = extractHeadingText($, el);
      if (headingText.length > 0) {
        pendingHeadings.push(headingText);
      }
      return;
    }

    if (hasClass(el, "reftext")) {
      const num = parseVerseNumber($(el).text());
      if (num !== null) {
        startVerse(num);
      }
      return;
    }

    // Separate continuation paragraphs within the same verse with a space.
    if (BLOCK_TAGS.has(tag) && currentVerseNum !== null && currentVerseText.length > 0) {
      currentVerseText += " ";
    }

    for (const child of el.children) {
      walk(child);
      if (stopped) return;
    }
  };

  for (const child of root.contents().toArray()) {
    walk(child);
    if (stopped) break;
  }

  flushVerse();

  if (verses.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Parsed zero verses for ${contextLabel}`,
      {
        help: "The fetched BibleHub page did not contain readable verse text.",
      },
    );
  }

  const footnotes = parseBsbFootnotes($, root);

  return { headings, verses, footnotes };
}
