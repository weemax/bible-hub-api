import { BibleHubError, type BibleHubErrorCode } from "./errors.js";

export interface ParseCsvEnumOptions<T extends string> {
  input: string | readonly string[];
  validValues: readonly T[];
  errorCode: BibleHubErrorCode;
  emptyMessage: string;
  invalidLabel: string;
  help: string;
  detailsValidKey: string;
}

export function parseCsvEnum<T extends string>(
  options: ParseCsvEnumOptions<T>,
): T[] {
  const {
    input,
    validValues,
    errorCode,
    emptyMessage,
    invalidLabel,
    help,
    detailsValidKey,
  } = options;

  const rawItems =
    typeof input === "string"
      ? input.split(",")
      : input.flatMap((part) => part.split(","));

  if (rawItems.length === 0) {
    throw new BibleHubError(errorCode, emptyMessage, {
      help,
      details: { input, [detailsValidKey]: [...validValues] },
    });
  }

  const validSet = new Set<string>(validValues);
  const parsed: T[] = [];
  const seen = new Set<T>();
  const invalid: string[] = [];

  for (const raw of rawItems) {
    const normalized = raw.trim().toLowerCase();
    if (!normalized || !validSet.has(normalized)) {
      invalid.push(raw.trim() || "(empty)");
      continue;
    }
    const value = normalized as T;
    if (!seen.has(value)) {
      seen.add(value);
      parsed.push(value);
    }
  }

  if (invalid.length > 0 || parsed.length === 0) {
    const invalidDesc = invalid.map((s) => `"${s}"`).join(", ");
    throw new BibleHubError(
      errorCode,
      `Invalid ${invalidLabel}${invalid.length > 1 ? "s" : ""}: ${invalidDesc}`,
      {
        help,
        details: {
          input,
          invalid,
          [detailsValidKey]: [...validValues],
        },
      },
    );
  }

  return parsed;
}
