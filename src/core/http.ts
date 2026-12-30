import { VERSION } from "../version.js";
import { BibleHubError } from "./errors.js";
import type { CoreOptions, FetchLike } from "./types.js";

export const DEFAULT_BASE_URL = "https://biblehub.com";
export const DEFAULT_USER_AGENT = `biblehub-cli/${VERSION}`;

export interface FetchHtmlResult {
  path: string;
  url: string;
  status: number;
  html: string | null;
}

export interface PageFetcher {
  fetchHtml(path: string): Promise<FetchHtmlResult>;
}

function normalizePath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

export function createPageFetcher(options: CoreOptions = {}): PageFetcher {
  const fetchFn: FetchLike = options.fetch ?? globalThis.fetch;
  const baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;

  return {
    async fetchHtml(rawPath: string): Promise<FetchHtmlResult> {
      const path = normalizePath(rawPath);
      const url = `${baseUrl}${path}`;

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
        return { path, url, status: 404, html: null };
      }

      if (!response.ok) {
        throw new BibleHubError(
          "UPSTREAM_ERROR",
          `BibleHub returned HTTP ${response.status} for ${path}`,
          {
            help: "Retry in a moment; BibleHub returned an unexpected upstream error.",
            details: { status: response.status, path },
          },
        );
      }

      const html = await response.text();
      return { path, url, status: response.status, html };
    },
  };
}
