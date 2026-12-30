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

export interface ConcordanceOccurrence {
  reference: string;
  book: string;
  morphology?: string;
  original: string;
  nas?: string;
  kjv?: string;
  int?: string;
}

export interface ConcordanceEntry {
  strongs: string;
  language: "greek" | "hebrew";
  word?: string;
  transliteration?: string;
  total_occurrences: number;
  available_occurrences: number;
  book?: string;
  book_name?: string;
  filtered_occurrences?: number;
  offset: number;
  limit: number;
  returned: number;
  occurrences: ConcordanceOccurrence[];
  message?: string;
  note?: string;
  help?: string;
}

export interface ListOccurrencesOptions extends CoreOptions {
  limit?: number;
  offset?: number;
  book?: string;
}
