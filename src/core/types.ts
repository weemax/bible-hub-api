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

export interface CriticalTextEdition {
  slug: string;
  name: string;
  text: string;
}

export interface NasbLexiconRow {
  phrase: string;
  original: string;
  transliteration: string;
  strongs: string;
  gloss: string;
  origin: string;
  origin_strongs?: string;
}

export interface KjvLexiconEntry {
  phrase?: string;
  original?: string;
  morphology?: string;
  transliteration: string;
  phonetic?: string;
  definition: string;
}

export interface AlignedLexiconTable {
  nasb: NasbLexiconRow[];
  kjv: KjvLexiconEntry[];
}

export interface VerseAnalysis {
  reference: string;
  verse: number;
  language: InterlinearLanguage;
  tokens: InterlinearToken[];
  text?: CriticalTextEdition[];
  lexicon?: AlignedLexiconTable;
}

export interface AvailableWord {
  gloss: string;
  transliteration: string;
  surface: string;
  strongs: string;
}

export interface PassageAnalysis {
  passage: string;
  word?: string;
  total_verses: number;
  verses_returned: number;
  matched_tokens?: number;
  truncated?: true;
  verses: VerseAnalysis[];
  definitions?: LexiconEntry[];
  message?: string;
  available_words?: AvailableWord[];
  help?: string;
}

export type AnalyzeIncludeView = "text" | "lexicon";

export interface AnalyzePassageOptions extends CoreOptions {
  full?: boolean;
  maxVerses?: number;
  include?: AnalyzeIncludeView | string | readonly string[];
  word?: string;
  define?: boolean;
}

export interface ParallelRendering {
  slug: string;
  name: string;
  text: string;
}

export interface ParallelPassage {
  passage: string;
  count: number;
  translations: ParallelRendering[];
}

export type ReadParallelPassageOptions = CoreOptions;

export interface LexicalSummary {
  title?: string;
  original_word?: string;
  part_of_speech?: string;
  transliteration?: string;
  pronunciation?: string;
  phonetic_spelling?: string;
  kjv?: string;
  nasb?: string;
  word_origin?: string;
  definition?: string;
}

export interface NasTranslationCount {
  rendering: string;
  count: number;
}

export interface NasExhaustiveConcordance {
  word_origin?: string;
  definition?: string;
  translations: NasTranslationCount[];
}

export type ScholarlyLexiconSource =
  | "Thayer's Greek Lexicon"
  | "Brown-Driver-Briggs";

export interface ScholarlyLexiconSection {
  source: ScholarlyLexiconSource;
  text: string;
  total_chars: number;
  truncated?: boolean;
}

export interface TopicalLexiconSection {
  text: string;
  total_chars: number;
  truncated?: boolean;
}

export type LexiconSectionName =
  | "summary"
  | "strongs"
  | "helps"
  | "nas"
  | "lexicon"
  | "topical"
  | "all";

export interface LexiconEntry {
  strongs: string;
  language: "greek" | "hebrew";
  base_entry?: string;
  summary?: LexicalSummary;
  strongs_concordance?: string;
  helps_word_studies?: string;
  nas_concordance?: NasExhaustiveConcordance;
  lexicon?: ScholarlyLexiconSection;
  topical_lexicon?: TopicalLexiconSection;
  forms_and_transliterations?: string[];
  note?: string;
  help?: string[];
}

export interface DefineStrongsOptions extends CoreOptions {
  full?: boolean;
  section?: LexiconSectionName | string | readonly string[];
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

export interface CacheStatus {
  cache_dir: string;
  page_count: number;
  total_bytes: number;
}

export interface ClearCacheResult {
  cache_dir: string;
  removed_count: number;
  removed_bytes: number;
  path_prefix?: string;
}
