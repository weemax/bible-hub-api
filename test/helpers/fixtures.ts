import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { FetchLike } from "../../src/core/types.js";

export function createTempCacheDir(prefix = "biblehub-test-cache-"): {
  dir: string;
  env: NodeJS.ProcessEnv;
  cleanup: () => void;
} {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  return {
    dir,
    env: { BIBLEHUB_CACHE_DIR: dir },
    cleanup: () => {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function findRepoRoot(startDir: string): string {
  let dir = startDir;
  while (!existsSync(resolve(dir, "package.json"))) {
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`Could not locate package.json from ${startDir}`);
    }
    dir = parent;
  }
  return dir;
}

const repoRoot = findRepoRoot(import.meta.dirname);
const fixturesRoot = resolve(repoRoot, "test", "fixtures");

export function loadFixtureHtml(relativePath: string): string {
  return readFileSync(resolve(fixturesRoot, relativePath), "utf8");
}

export interface RecordedFetch {
  fetch: FetchLike;
  requests: string[];
}

export function createFixtureFetch(
  routes: Record<string, { status?: number; body: string }>,
): RecordedFetch {
  const requests: string[] = [];

  const fetch: FetchLike = async (input) => {
    const urlStr = typeof input === "string" ? input : input.toString();
    requests.push(urlStr);
    const pathname = new URL(urlStr).pathname;
    const match = routes[pathname];
    if (!match) {
      return new Response("<title>Menu</title><body></body>", {
        status: 404,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    return new Response(match.body, {
      status: match.status ?? 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  };

  return { fetch, requests };
}
