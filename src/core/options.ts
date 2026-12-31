import type { CoreOptions } from "./types.js";

export function extractCoreOptions(
  options: CoreOptions,
  overrides: Partial<CoreOptions> = {},
): CoreOptions {
  const merged = { ...options, ...overrides };
  return {
    ...(merged.fetch !== undefined ? { fetch: merged.fetch } : {}),
    ...(merged.baseUrl !== undefined ? { baseUrl: merged.baseUrl } : {}),
    ...(merged.userAgent !== undefined ? { userAgent: merged.userAgent } : {}),
    ...(merged.cacheDir !== undefined ? { cacheDir: merged.cacheDir } : {}),
    ...(merged.env !== undefined ? { env: merged.env } : {}),
    ...(merged.homeDir !== undefined ? { homeDir: merged.homeDir } : {}),
    ...(merged.refresh !== undefined ? { refresh: merged.refresh } : {}),
    ...(merged.maxConcurrency !== undefined
      ? { maxConcurrency: merged.maxConcurrency }
      : {}),
    ...(merged.maxRetries !== undefined
      ? { maxRetries: merged.maxRetries }
      : {}),
    ...(merged.retryBaseDelayMs !== undefined
      ? { retryBaseDelayMs: merged.retryBaseDelayMs }
      : {}),
    ...(merged.retryMaxDelayMs !== undefined
      ? { retryMaxDelayMs: merged.retryMaxDelayMs }
      : {}),
    ...(merged.sleep !== undefined ? { sleep: merged.sleep } : {}),
  };
}
