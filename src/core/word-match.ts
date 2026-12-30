import type { ParsedInterlinearToken } from "./parsers/interlinear.js";

function normalizeGlossWords(text: string): string[] {
  const cleaned = text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .trim();
  if (cleaned.length === 0) {
    return [];
  }
  return cleaned.split(/\s+/);
}

function isContiguousSubsequence(
  haystack: readonly string[],
  needle: readonly string[],
): boolean {
  if (needle.length === 0 || needle.length > haystack.length) {
    return false;
  }
  for (let start = 0; start <= haystack.length - needle.length; start++) {
    let matched = true;
    for (let i = 0; i < needle.length; i++) {
      if (haystack[start + i] !== needle[i]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return true;
    }
  }
  return false;
}

function normalizeTranslitPlain(text: string): string {
  return text
    .replace(/[əƏ]/g, "e")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function normalizeTranslitDigraph(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[əƏ]/g, "e")
    .replace(/[šŠ]/g, "sh")
    .replace(/[ṣṢ]/g, "ts")
    .replace(/[ḥḤ]/g, "ch")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

interface NormalizedScript {
  words: string[];
  compact: string;
}

function normalizeScript(text: string): NormalizedScript {
  const stripped = text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/ς/g, "σ");
  const spaced = stripped.replace(/[^\p{L}\p{N}\s]+/gu, " ").trim();
  const words = spaced.length > 0 ? spaced.split(/\s+/) : [];
  return {
    words,
    compact: words.join(""),
  };
}

export function matchesInterlinearToken(
  token: ParsedInterlinearToken,
  rawQuery: string,
): boolean {
  const query = rawQuery.trim();
  if (query.length === 0) {
    return false;
  }

  // 1. English gloss (whole-word / phrase boundary match)
  const queryGlossWords = normalizeGlossWords(query);
  if (queryGlossWords.length > 0) {
    const tokenGlossWords = normalizeGlossWords(token.gloss);
    if (isContiguousSubsequence(tokenGlossWords, queryGlossWords)) {
      return true;
    }
  }

  // 2. Transliteration & BibleHub ASCII transliteration slug
  const queryTranslitCandidates = new Set<string>();
  const queryPlain = normalizeTranslitPlain(query);
  if (queryPlain.length > 0) {
    queryTranslitCandidates.add(queryPlain);
  }
  const queryDigraph = normalizeTranslitDigraph(query);
  if (queryDigraph.length > 0) {
    queryTranslitCandidates.add(queryDigraph);
  }

  if (queryTranslitCandidates.size > 0) {
    const tokenTranslitCandidates = new Set<string>();
    const tokenPlain = normalizeTranslitPlain(token.transliteration);
    if (tokenPlain.length > 0) {
      tokenTranslitCandidates.add(tokenPlain);
    }
    const tokenDigraph = normalizeTranslitDigraph(token.transliteration);
    if (tokenDigraph.length > 0) {
      tokenTranslitCandidates.add(tokenDigraph);
    }
    if (token.transliterationSlug) {
      const tokenSlug = normalizeTranslitPlain(token.transliterationSlug);
      if (tokenSlug.length > 0) {
        tokenTranslitCandidates.add(tokenSlug);
      }
    }

    for (const candidate of queryTranslitCandidates) {
      if (tokenTranslitCandidates.has(candidate)) {
        return true;
      }
    }
  }

  // 3. Original-language script (Greek / Hebrew / Aramaic surface form)
  const queryScript = normalizeScript(query);
  if (queryScript.compact.length > 0) {
    const tokenScript = normalizeScript(token.surface);
    if (
      tokenScript.compact === queryScript.compact ||
      isContiguousSubsequence(tokenScript.words, queryScript.words)
    ) {
      return true;
    }
  }

  return false;
}

export function filterInterlinearTokens(
  tokens: readonly ParsedInterlinearToken[],
  rawQuery: string,
): ParsedInterlinearToken[] {
  return tokens.filter((token) => matchesInterlinearToken(token, rawQuery));
}
