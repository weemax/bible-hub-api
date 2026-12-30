import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

export const CACHE_HTML_DIRNAME = "html";

export interface CacheDirOptions {
  cacheDir?: string;
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
}

export interface HtmlCache {
  readonly dir: string;
  readonly htmlDir: string;
  filePathFor(bibleHubPath: string): string;
  get(bibleHubPath: string): Promise<string | null>;
  set(bibleHubPath: string, html: string): Promise<void>;
}

export function resolveCacheDir(options: CacheDirOptions = {}): string {
  const explicit = options.cacheDir?.trim();
  if (explicit) {
    return resolve(explicit);
  }

  const env = options.env ?? process.env;
  const fromBibleHubEnv = env["BIBLEHUB_CACHE_DIR"]?.trim();
  if (fromBibleHubEnv) {
    return resolve(fromBibleHubEnv);
  }

  const fromXdg = env["XDG_CACHE_HOME"]?.trim();
  if (fromXdg) {
    return resolve(fromXdg, "biblehub");
  }

  const home = options.homeDir ?? homedir();
  return resolve(home, ".cache", "biblehub");
}

export function normalizeCacheKey(rawPath: string): string {
  if (rawPath.includes("\0") || rawPath.includes("\\")) {
    throw new Error(`Invalid cache path: "${rawPath}"`);
  }

  const trimmed = rawPath.replace(/^\/+/, "");
  if (trimmed.length === 0) {
    throw new Error(`Invalid empty cache path: "${rawPath}"`);
  }

  const segments = trimmed.split("/");
  for (const segment of segments) {
    if (segment.length === 0 || segment === "." || segment === "..") {
      throw new Error(`Invalid cache path segment in "${rawPath}"`);
    }
  }

  return segments.join("/");
}

export function createHtmlCache(options: CacheDirOptions = {}): HtmlCache {
  const dir = resolveCacheDir(options);
  const htmlDir = join(dir, CACHE_HTML_DIRNAME);

  function filePathFor(bibleHubPath: string): string {
    const key = normalizeCacheKey(bibleHubPath);
    const target = resolve(htmlDir, `${key}.gz`);
    const rel = relative(htmlDir, target);
    if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
      throw new Error(`Cache path escapes cache root: "${bibleHubPath}"`);
    }
    return target;
  }

  return {
    dir,
    htmlDir,
    filePathFor,

    async get(bibleHubPath: string): Promise<string | null> {
      const filePath = filePathFor(bibleHubPath);
      let compressed: Buffer;
      try {
        compressed = await readFile(filePath);
      } catch (err) {
        if ((err as NodeJS.ErrnoException | null)?.code === "ENOENT") {
          return null;
        }
        throw err;
      }
      const decompressed = await gunzipAsync(compressed);
      return decompressed.toString("utf8");
    },

    async set(bibleHubPath: string, html: string): Promise<void> {
      const filePath = filePathFor(bibleHubPath);
      await mkdir(dirname(filePath), { recursive: true });
      const compressed = await gzipAsync(Buffer.from(html, "utf8"));
      const tmpPath = `${filePath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
      try {
        await writeFile(tmpPath, compressed);
        await rename(tmpPath, filePath);
      } catch (err) {
        await unlink(tmpPath).catch(() => {});
        throw err;
      }
    },
  };
}
