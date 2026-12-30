import { VERSION } from "../version.js";
import { createHtmlCache } from "./cache.js";
import { BibleHubError } from "./errors.js";
import type { CoreOptions, FetchLike, SleepLike } from "./types.js";

export const DEFAULT_BASE_URL = "https://biblehub.com";
export const DEFAULT_USER_AGENT = `biblehub-cli/${VERSION} (+https://github.com/weemax/bible-hub-api)`;
export const DEFAULT_MAX_CONCURRENCY = 2;
export const DEFAULT_MAX_RETRIES = 3;
export const DEFAULT_RETRY_BASE_DELAY_MS = 250;
export const DEFAULT_RETRY_MAX_DELAY_MS = 10_000;

const defaultSleep: SleepLike = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) {
    return null;
  }
  const trimmed = headerValue.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return Math.max(0, Math.round(Number(trimmed) * 1000));
  }
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    return Math.max(0, parsedDate - Date.now());
  }
  return null;
}

function computeRetryDelayMs(
  attempt: number,
  retryAfterHeader: string | null,
  baseDelayMs: number,
  maxDelayMs: number,
): number {
  const fromHeader = parseRetryAfterMs(retryAfterHeader);
  if (fromHeader !== null) {
    return Math.min(fromHeader, maxDelayMs);
  }
  return Math.min(baseDelayMs * 2 ** attempt, maxDelayMs);
}

interface ConcurrencyLimiter {
  run<T>(task: () => Promise<T>): Promise<T>;
}

function createConcurrencyLimiter(maxConcurrency: number): ConcurrencyLimiter {
  const limit = Math.max(1, Math.floor(maxConcurrency));
  let active = 0;
  const queue: Array<() => void> = [];

  async function acquire(): Promise<void> {
    if (active < limit) {
      active += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      queue.push(resolve);
    });
  }

  function release(): void {
    const next = queue.shift();
    if (next) {
      next();
    } else {
      active -= 1;
    }
  }

  return {
    async run<T>(task: () => Promise<T>): Promise<T> {
      await acquire();
      try {
        return await task();
      } finally {
        release();
      }
    },
  };
}

const defaultConcurrencyLimiter = createConcurrencyLimiter(
  DEFAULT_MAX_CONCURRENCY,
);

export interface FetchHtmlResult {
  path: string;
  url: string;
  status: number;
  html: string | null;
  fromCache: boolean;
}

export interface FetchHtmlOptions {
  refresh?: boolean;
}

export interface PageFetcher {
  fetchHtml(path: string, options?: FetchHtmlOptions): Promise<FetchHtmlResult>;
}

function normalizePath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

export function createPageFetcher(options: CoreOptions = {}): PageFetcher {
  const fetchFn: FetchLike = options.fetch ?? globalThis.fetch;
  const baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  const defaultRefresh = options.refresh ?? false;
  const maxRetries = Math.max(
    0,
    Math.floor(options.maxRetries ?? DEFAULT_MAX_RETRIES),
  );
  const retryBaseDelayMs = Math.max(
    0,
    options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS,
  );
  const retryMaxDelayMs = Math.max(
    0,
    options.retryMaxDelayMs ?? DEFAULT_RETRY_MAX_DELAY_MS,
  );
  const sleepFn: SleepLike = options.sleep ?? defaultSleep;
  const limiter =
    options.maxConcurrency === undefined
      ? defaultConcurrencyLimiter
      : createConcurrencyLimiter(options.maxConcurrency);
  const cache = createHtmlCache({
    cacheDir: options.cacheDir,
    env: options.env,
    homeDir: options.homeDir,
  });

  type AttemptOutcome =
    | { kind: "ok"; status: number; html: string }
    | { kind: "not_found" }
    | { kind: "retry"; status: number; retryAfter: string | null };

  return {
    async fetchHtml(
      rawPath: string,
      fetchOptions: FetchHtmlOptions = {},
    ): Promise<FetchHtmlResult> {
      const path = normalizePath(rawPath);
      const url = `${baseUrl}${path}`;
      const refresh = fetchOptions.refresh ?? defaultRefresh;

      if (!refresh) {
        const cachedHtml = await cache.get(path);
        if (cachedHtml !== null) {
          return { path, url, status: 200, html: cachedHtml, fromCache: true };
        }
      }

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const outcome: AttemptOutcome = await limiter.run(async () => {
          let response: Response;
          try {
            response = await fetchFn(url, {
              headers: {
                "User-Agent": userAgent,
                Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
              },
            });
          } catch (cause) {
            throw new BibleHubError(
              "UPSTREAM_ERROR",
              `Network error fetching ${path}`,
              {
                help: "Check network connectivity and retry the command.",
                cause,
              },
            );
          }

          if (response.status === 404) {
            await response.body?.cancel().catch(() => {});
            return { kind: "not_found" };
          }

          if (response.ok) {
            const html = await response.text();
            return { kind: "ok", status: response.status, html };
          }

          if (isRetryableStatus(response.status)) {
            const retryAfter = response.headers?.get("retry-after") ?? null;
            await response.body?.cancel().catch(() => {});
            return { kind: "retry", status: response.status, retryAfter };
          }

          await response.body?.cancel().catch(() => {});
          throw new BibleHubError(
            "UPSTREAM_ERROR",
            `BibleHub returned HTTP ${response.status} for ${path}`,
            {
              help: "Retry in a moment; BibleHub returned an unexpected upstream error.",
              details: { status: response.status, path },
            },
          );
        });

        if (outcome.kind === "not_found") {
          return { path, url, status: 404, html: null, fromCache: false };
        }

        if (outcome.kind === "ok") {
          await cache.set(path, outcome.html);
          return {
            path,
            url,
            status: outcome.status,
            html: outcome.html,
            fromCache: false,
          };
        }

        if (attempt < maxRetries) {
          const delayMs = computeRetryDelayMs(
            attempt,
            outcome.retryAfter,
            retryBaseDelayMs,
            retryMaxDelayMs,
          );
          await sleepFn(delayMs);
          continue;
        }

        throw new BibleHubError(
          "UPSTREAM_ERROR",
          `BibleHub returned HTTP ${outcome.status} for ${path} after ${attempt + 1} attempts`,
          {
            help: "Retry in a moment; BibleHub returned an unexpected upstream error.",
            details: {
              status: outcome.status,
              path,
              attempts: attempt + 1,
            },
          },
        );
      }

      throw new BibleHubError(
        "UPSTREAM_ERROR",
        `Failed to fetch ${path}`,
        {
          help: "Retry in a moment; BibleHub returned an unexpected upstream error.",
          details: { path },
        },
      );
    },
  };
}
