import { BibleHubError } from "./errors.js";
import type { Testament } from "./types.js";

export type TranslationCoverage = "full" | "nt" | "ot";

export interface TranslationInfo {
  /** Canonical BibleHub URL path slug (e.g. "bsb", "nasb_", "nasb", "wey") */
  slug: string;
  /** Short uppercase display code (e.g. "BSB", "NASB", "NASB95", "WEY") */
  code: string;
  /** Display name on BibleHub */
  name: string;
  /** Testament coverage */
  coverage: TranslationCoverage;
  /** User-facing aliases accepted by --translation / BIBLEHUB_TRANSLATION */
  aliases: readonly string[];
}

export const DEFAULT_TRANSLATION_SLUG = "bsb";

export const TRANSLATIONS: readonly TranslationInfo[] = [
  // Full Bible (36)
  { slug: "niv", code: "NIV", name: "New International Version", coverage: "full", aliases: [] },
  { slug: "nlt", code: "NLT", name: "New Living Translation", coverage: "full", aliases: [] },
  { slug: "esv", code: "ESV", name: "English Standard Version", coverage: "full", aliases: [] },
  { slug: "bsb", code: "BSB", name: "Berean Standard Bible", coverage: "full", aliases: [] },
  { slug: "blb", code: "BLB", name: "Berean Literal Bible", coverage: "full", aliases: [] },
  { slug: "kjv", code: "KJV", name: "King James Bible", coverage: "full", aliases: [] },
  { slug: "nkjv", code: "NKJV", name: "New King James Version", coverage: "full", aliases: [] },
  {
    slug: "nasb_",
    code: "NASB",
    name: "New American Standard Bible",
    coverage: "full",
    aliases: ["nasb", "nasb2020", "nasb20"],
  },
  {
    slug: "nasb",
    code: "NASB95",
    name: "NASB 1995",
    coverage: "full",
    aliases: ["nasb95", "nasb1995"],
  },
  {
    slug: "nasb77",
    code: "NASB77",
    name: "NASB 1977",
    coverage: "full",
    aliases: ["nasb1977"],
  },
  { slug: "lsb", code: "LSB", name: "Legacy Standard Bible", coverage: "full", aliases: [] },
  { slug: "amp", code: "AMP", name: "Amplified Bible", coverage: "full", aliases: [] },
  { slug: "bab", code: "BAB", name: "Berean Annotated Bible", coverage: "full", aliases: [] },
  { slug: "csb", code: "CSB", name: "Christian Standard Bible", coverage: "full", aliases: [] },
  { slug: "hcsb", code: "HCSB", name: "Holman Christian Standard Bible", coverage: "full", aliases: [] },
  { slug: "asv", code: "ASV", name: "American Standard Version", coverage: "full", aliases: [] },
  { slug: "cev", code: "CEV", name: "Contemporary English Version", coverage: "full", aliases: [] },
  { slug: "erv", code: "ERV", name: "English Revised Version", coverage: "full", aliases: [] },
  { slug: "gwt", code: "GWT", name: "GOD'S WORD® Translation", coverage: "full", aliases: ["gw"] },
  { slug: "gnt", code: "GNT", name: "Good News Translation", coverage: "full", aliases: ["gnb"] },
  { slug: "isv", code: "ISV", name: "International Standard Version", coverage: "full", aliases: [] },
  { slug: "net", code: "NET", name: "NET Bible", coverage: "full", aliases: [] },
  { slug: "nheb", code: "NHEB", name: "New Heart English Bible", coverage: "full", aliases: [] },
  { slug: "wbt", code: "WBT", name: "Webster's Bible Translation", coverage: "full", aliases: [] },
  { slug: "msb", code: "MSB", name: "Majority Standard Bible", coverage: "full", aliases: [] },
  { slug: "web", code: "WEB", name: "World English Bible", coverage: "full", aliases: [] },
  { slug: "lsv", code: "LSV", name: "Literal Standard Version", coverage: "full", aliases: [] },
  { slug: "ylt", code: "YLT", name: "Young's Literal Translation", coverage: "full", aliases: [] },
  { slug: "reb", code: "REB", name: "Rotherham's Emphasized Bible", coverage: "full", aliases: [] },
  { slug: "slt", code: "SLT", name: "Smith's Literal Translation", coverage: "full", aliases: [] },
  { slug: "drb", code: "DRB", name: "Douay-Rheims Bible", coverage: "full", aliases: ["dra"] },
  { slug: "cpdv", code: "CPDV", name: "Catholic Public Domain Version", coverage: "full", aliases: [] },
  { slug: "nabre", code: "NABRE", name: "New American Bible", coverage: "full", aliases: ["nab"] },
  { slug: "nrsvce", code: "NRSVCE", name: "New Revised Standard Version", coverage: "full", aliases: ["nrsv"] },
  { slug: "lamsa", code: "LAMSA", name: "Lamsa Bible", coverage: "full", aliases: [] },
  { slug: "hpbt", code: "HPBT", name: "Peshitta Holy Bible Translated", coverage: "full", aliases: [] },

  // New Testament only (8)
  {
    slug: "wey",
    code: "WEY",
    name: "Weymouth New Testament",
    coverage: "nt",
    aliases: ["weymouth", "wnt"],
  },
  {
    slug: "aramaic-plain-english",
    code: "ABPE",
    name: "Aramaic Bible in Plain English",
    coverage: "nt",
    aliases: ["abpe", "aramaic"],
  },
  { slug: "anderson", code: "ANDERSON", name: "Anderson New Testament", coverage: "nt", aliases: [] },
  { slug: "godbey", code: "GODBEY", name: "Godbey New Testament", coverage: "nt", aliases: [] },
  { slug: "haweis", code: "HAWEIS", name: "Haweis New Testament", coverage: "nt", aliases: [] },
  { slug: "mace", code: "MACE", name: "Mace New Testament", coverage: "nt", aliases: [] },
  { slug: "worrell", code: "WORRELL", name: "Worrell New Testament", coverage: "nt", aliases: [] },
  { slug: "worsley", code: "WORSLEY", name: "Worsley New Testament", coverage: "nt", aliases: [] },

  // Old Testament only (2)
  {
    slug: "jps",
    code: "JPS",
    name: "JPS Tanakh 1917",
    coverage: "ot",
    aliases: ["jps1917"],
  },
  {
    slug: "sep",
    code: "SEP",
    name: "Brenton Septuagint Translation",
    coverage: "ot",
    aliases: ["lxx", "brenton"],
  },
];

const BY_URL_SLUG = new Map<string, TranslationInfo>();
const BY_ALIAS = new Map<string, TranslationInfo>();

for (const translation of TRANSLATIONS) {
  BY_URL_SLUG.set(translation.slug.toLowerCase(), translation);
  for (const alias of translation.aliases) {
    BY_ALIAS.set(alias.toLowerCase(), translation);
  }
}

function normalizeTranslationKey(raw: string): string {
  return raw.trim().toLowerCase();
}

export function listTranslations(): TranslationInfo[] {
  return TRANSLATIONS.map((translation) => ({
    ...translation,
    aliases: [...translation.aliases],
  }));
}

export function findTranslationByUrlSlug(urlSlug: string): TranslationInfo | undefined {
  const key = normalizeTranslationKey(urlSlug);
  if (!key) return undefined;
  return BY_URL_SLUG.get(key);
}

export function isTranslationSupportedForTestament(
  translation: TranslationInfo,
  testament: Testament,
): boolean {
  return translation.coverage === "full" || translation.coverage === testament;
}

export function resolveTranslation(
  input?: string,
  env: NodeJS.ProcessEnv = process.env,
): TranslationInfo {
  const explicit = input?.trim();
  const fromEnv = env["BIBLEHUB_TRANSLATION"]?.trim();
  const raw = explicit || fromEnv || DEFAULT_TRANSLATION_SLUG;
  const key = normalizeTranslationKey(raw);

  // Check aliases BEFORE direct URL slug so "nasb" resolves to NASB 2020 ("nasb_")
  // while "nasb95" resolves to NASB 1995 ("nasb").
  const match = BY_ALIAS.get(key) ?? BY_URL_SLUG.get(key);
  if (!match) {
    throw new BibleHubError(
      "UNKNOWN_TRANSLATION",
      `Unknown translation "${raw}"`,
      {
        help: 'Run `biblehub translations` to list supported slugs and aliases (e.g. bsb, niv, esv, nasb, nasb95, kjv, nlt).',
        details: { translation: raw },
      },
    );
  }

  return match;
}
