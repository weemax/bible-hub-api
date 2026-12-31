import type { Element } from "domhandler";

export const STRONGS_HREF_RE = /(?:^|\/)(greek|hebrew)\/(\d+[a-z]?)\.htm$/i;

export function normalizeWhitespace(raw: string): string {
  return raw.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

export function getClassList(el: Element): string[] {
  const raw = el.attribs?.["class"];
  if (!raw) return [];
  return raw.trim().split(/\s+/);
}

export function hasClass(el: Element, cls: string): boolean {
  return getClassList(el).includes(cls);
}

export function hasAnyClass(el: Element, classes: Iterable<string>): boolean {
  const list = getClassList(el);
  if (list.length === 0) return false;
  if (classes instanceof Set) {
    for (const cls of list) {
      if (classes.has(cls)) return true;
    }
    return false;
  }
  const target = new Set(classes);
  for (const cls of list) {
    if (target.has(cls)) return true;
  }
  return false;
}

export function extractStrongsFromHref(
  href: string | undefined,
): string | undefined {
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
