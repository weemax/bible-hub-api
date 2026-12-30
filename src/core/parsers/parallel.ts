import * as cheerio from "cheerio";
import type { Element } from "domhandler";
import { BibleHubError } from "../errors.js";
import { findTranslationByUrlSlug } from "../translations.js";
import type { ParallelRendering } from "../types.js";

const IGNORED_NAV_SLUGS = new Set(["parallel", "multi"]);

function getClassList(el: Element): string[] {
  const raw = el.attribs?.["class"];
  if (!raw) return [];
  return raw.trim().split(/\s+/);
}

function hasClass(el: Element, cls: string): boolean {
  return getClassList(el).includes(cls);
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function extractUrlSlug(href: string): string | null {
  const trimmed = href.trim();
  if (!trimmed) return null;

  let pathname = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      return null;
    }
  }

  const match = pathname.match(/^\/([^/]+)\//);
  return match?.[1] ? match[1].toLowerCase() : null;
}

export function parseParallelHtml(
  html: string,
  contextLabel = "parallel verse",
): ParallelRendering[] {
  const $ = cheerio.load(html);
  const root = $("#par").first();

  if (root.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Could not locate parallel verse container while parsing ${contextLabel}`,
      {
        help: "BibleHub returned unexpected HTML without a parallel translations container.",
      },
    );
  }

  const renderings: ParallelRendering[] = [];
  const seenSlugs = new Set<string>();

  let currentSlug: string | null = null;
  let currentName = "";
  let currentText = "";

  const flush = () => {
    if (currentSlug !== null) {
      const cleaned = normalizeWhitespace(currentText);
      if (cleaned.length > 0 && !seenSlugs.has(currentSlug)) {
        seenSlugs.add(currentSlug);
        renderings.push({
          slug: currentSlug,
          name: currentName,
          text: cleaned,
        });
      }
    }
    currentSlug = null;
    currentName = "";
    currentText = "";
  };

  for (const node of root.contents().toArray()) {
    if (node.type === "text") {
      if (currentSlug !== null) {
        currentText += node.data;
      }
      continue;
    }

    if (node.type !== "tag") {
      continue;
    }

    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (hasClass(el, "vheading2") || hasClass(el, "p")) {
      flush();
      continue;
    }

    if (hasClass(el, "versiontext")) {
      flush();
      const link = $(el).find("a[href]").first();
      if (link.length === 0) {
        continue;
      }

      const linkEl = link.get(0);
      if (linkEl && linkEl.type === "tag" && hasClass(linkEl, "clickchap3")) {
        continue;
      }

      const urlSlug = extractUrlSlug(link.attr("href") ?? "");
      if (!urlSlug || IGNORED_NAV_SLUGS.has(urlSlug)) {
        continue;
      }

      const info = findTranslationByUrlSlug(urlSlug);
      currentSlug = info?.slug ?? urlSlug;
      currentName = info?.name ?? normalizeWhitespace(link.text());
      currentText = "";
      continue;
    }

    if (currentSlug !== null) {
      if (tag === "br") {
        if (currentText.length > 0) {
          currentText += " ";
        }
      } else {
        // Preserves inline <i>, non-standard <bld>, etc.
        currentText += $(el).text();
      }
    }
  }

  flush();

  if (renderings.length === 0) {
    throw new BibleHubError(
      "PARSE_ERROR",
      `Parsed zero parallel translation renderings for ${contextLabel}`,
      {
        help: "The fetched BibleHub parallel page did not contain readable translation renderings.",
      },
    );
  }

  return renderings;
}
