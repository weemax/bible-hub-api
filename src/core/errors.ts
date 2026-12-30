export type BibleHubErrorCode =
  | "INVALID_REFERENCE"
  | "CROSS_CHAPTER_UNSUPPORTED"
  | "INVALID_STRONGS"
  | "INVALID_SECTION"
  | "INVALID_INCLUDE"
  | "INVALID_ARGUMENT"
  | "UNKNOWN_TRANSLATION"
  | "INVALID_CACHE_PATH"
  | "PASSAGE_NOT_FOUND"
  | "STRONGS_NOT_FOUND"
  | "TRANSLATION_UNSUPPORTED"
  | "PARSE_ERROR"
  | "UPSTREAM_ERROR";

const VALIDATION_ERROR_CODES = new Set<BibleHubErrorCode>([
  "INVALID_REFERENCE",
  "CROSS_CHAPTER_UNSUPPORTED",
  "INVALID_STRONGS",
  "INVALID_SECTION",
  "INVALID_INCLUDE",
  "INVALID_ARGUMENT",
  "UNKNOWN_TRANSLATION",
  "INVALID_CACHE_PATH",
]);

export interface BibleHubErrorOptions {
  help?: string;
  details?: Record<string, unknown>;
  cause?: unknown;
}

export class BibleHubError extends Error {
  readonly code: BibleHubErrorCode;
  readonly exitCode: 1 | 2;
  readonly help?: string;
  readonly details?: Record<string, unknown>;

  constructor(
    code: BibleHubErrorCode,
    message: string,
    options: BibleHubErrorOptions = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "BibleHubError";
    this.code = code;
    this.exitCode = VALIDATION_ERROR_CODES.has(code) ? 2 : 1;
    this.help = options.help;
    this.details = options.details;
  }
}

export function isBibleHubError(err: unknown): err is BibleHubError {
  return err instanceof BibleHubError;
}
