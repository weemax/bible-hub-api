import { BibleHubError } from "./errors.js";

export type StrongsLanguage = "greek" | "hebrew";

export interface ParsedStrongsNumber {
  language: StrongsLanguage;
  number: number;
  suffix?: string;
  canonical: string;
  urlPath: string;
}

const STRONGS_PATTERN = /^([gh])(\d+)([a-z])?$/i;

export function parseStrongsNumber(input: string): ParsedStrongsNumber {
  const trimmed = input.trim();
  const match = STRONGS_PATTERN.exec(trimmed);

  if (!match) {
    throw new BibleHubError(
      "INVALID_STRONGS",
      `Invalid Strong's Number: "${input}"`,
      {
        help: 'Use a Greek (G) or Hebrew/Aramaic (H) Strong\'s Number, e.g. `biblehub define G3056` or `biblehub define H7225`.',
        details: { input },
      },
    );
  }

  const rawPrefix = match[1]!.toUpperCase();
  const rawDigits = match[2]!;
  const rawSuffix = match[3]?.toLowerCase();

  const number = Number.parseInt(rawDigits, 10);
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new BibleHubError(
      "INVALID_STRONGS",
      `Invalid Strong's Number: "${input}" (number must be positive)`,
      {
        help: 'Use a positive Greek (G) or Hebrew/Aramaic (H) Strong\'s Number, e.g. `biblehub define G3056` or `biblehub define H7225`.',
        details: { input },
      },
    );
  }

  const language: StrongsLanguage = rawPrefix === "G" ? "greek" : "hebrew";
  const canonical = `${rawPrefix}${number}${rawSuffix ?? ""}`;
  const urlPath = `/${language}/${number}${rawSuffix ?? ""}.htm`;

  return {
    language,
    number,
    ...(rawSuffix !== undefined ? { suffix: rawSuffix } : {}),
    canonical,
    urlPath,
  };
}
