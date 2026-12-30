export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export type SleepLike = (ms: number) => Promise<void>;

export interface CoreOptions {
  fetch?: FetchLike;
  baseUrl?: string;
  userAgent?: string;
  cacheDir?: string;
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
  refresh?: boolean;
  maxConcurrency?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  retryMaxDelayMs?: number;
  sleep?: SleepLike;
}

export type Testament = "ot" | "nt";

export interface PassageReference {
  bookSlug: string;
  bookName: string;
  testament: Testament;
  chapter: number;
  startVerse?: number;
  endVerse?: number;
  canonical: string;
}

export interface PassageHeading {
  before_verse: number;
  text: string;
}

export interface PassageVerse {
  verse: number;
  text: string;
  omitted?: true;
}

export interface PassageFootnote {
  verse: number;
  marker: string;
  text: string;
}

export interface Passage {
  passage: string;
  translation: string;
  translation_name: string;
  headings: PassageHeading[];
  verses: PassageVerse[];
  omitted_verses?: number[];
  footnotes: PassageFootnote[];
  note?: string;
}

export interface ReadPassageOptions extends CoreOptions {
  translation?: string;
}

export type InterlinearLanguage = "greek" | "hebrew";

export interface InterlinearToken {
  strongs: string;
  surface: string;
  transliteration: string;
  gloss: string;
  morphology: string;
  morphology_description: string;
}

export interface VerseAnalysis {
  reference: string;
  verse: number;
  language: InterlinearLanguage;
  tokens: InterlinearToken[];
}

export interface PassageAnalysis {
  passage: string;
  total_verses: number;
  verses_returned: number;
  truncated?: true;
  verses: VerseAnalysis[];
  help?: string;
}

export interface AnalyzePassageOptions extends CoreOptions {
  full?: boolean;
  maxVerses?: number;
}
