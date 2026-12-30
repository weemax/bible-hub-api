export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface CoreOptions {
  fetch?: FetchLike;
  baseUrl?: string;
  userAgent?: string;
}

export interface PassageReference {
  bookSlug: string;
  bookName: string;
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
  footnotes: PassageFootnote[];
}

export interface ReadPassageOptions extends CoreOptions {
  translation?: string;
}
