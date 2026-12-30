import { BibleHubError } from "./errors.js";

export type StrongsLanguage = "greek" | "hebrew";

export interface StrongsNumber {
  language: StrongsLanguage;
  number: number;
  suffix?: string;
  canonical: string;
}

const STRONGS_PATTERN = /^([gh])(\d+)([a-z])?$/i;

export function parseStrongsNumber(input: string): StrongsNumber {
  const trimmed = input.trim();
  const match = trimmed.match(STRONGS_PATTERN);
  if (!match) {
    throw new BibleHubError(
      "INVALID_STRONGS",
      `Invalid Strong's Number "${input}"`,
      {
        help: 'Use a Greek or Hebrew Strong\'s Number such as "G3056", "H7225", or "H1254a".',
      },
    );
  }

  const prefix = match[1]!.toUpperCase();
  const number = Number.parseInt(match[2]!, 10);
  const suffix = match[3]?.toLowerCase();

  if (!Number.isSafeInteger(number) || number < 1) {
    throw new BibleHubError(
      "INVALID_STRONGS",
      `Strong's Number must be a positive integer in "${input}"`,
      {
        help: 'Use a Greek or Hebrew Strong\'s Number such as "G3056", "H7225", or "H1254a".',
      },
    );
  }

  const language: StrongsLanguage = prefix === "G" ? "greek" : "hebrew";
  const canonical = `${prefix}${number}${suffix ?? ""}`;

  return {
    language,
    number,
    ...(suffix !== undefined ? { suffix } : {}),
    canonical,
  };
}
