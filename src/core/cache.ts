import { randomBytes } from "node:crypto";
import {
  lstat,
  mkdir,
  readdir,
  readFile,
  rename,
  rmdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import { BibleHubError } from "./errors.js";
import type { CacheStatus, ClearCacheResult } from "./types.js";

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

export const CACHE_HTML_DIRNAME = "html";

export interface CacheDirOptions {
  cacheDir?: string;
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
}

export interface ClearCacheOptions extends CacheDirOptions {
  pathPrefix?: string;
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

interface CachedFileEntry {
  fullPath: string;
  key: string;
  bytes: number;
}

async function listCachedEntries(
  htmlDir: string,
  currentDir: string = htmlDir,
  keyPrefix: string = "",
): Promise<CachedFileEntry[]> {
  let entries;
  try {
    entries = await readdir(currentDir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException | null)?.code === "ENOENT") {
      return [];
    }
    throw err;
  }

  const results: CachedFileEntry[] = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink()) {
      continue;
    }
    const fullPath = join(currentDir, entry.name);
    const relKey = keyPrefix ? `${keyPrefix}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      const nested = await listCachedEntries(htmlDir, fullPath, relKey);
      results.push(...nested);
    } else if (entry.isFile() && entry.name.endsWith(".gz")) {
      let info;
      try {
        info = await lstat(fullPath);
      } catch (err) {
        if ((err as NodeJS.ErrnoException | null)?.code === "ENOENT") {
          continue;
        }
        throw err;
      }
      if (!info.isFile() || info.isSymbolicLink()) {
        continue;
      }
      results.push({
        fullPath,
        key: relKey.slice(0, -3),
        bytes: info.size,
      });
    }
  }
  return results;
}

export async function getCacheStatus(
  options: CacheDirOptions = {},
): Promise<CacheStatus> {
  const dir = resolveCacheDir(options);
  const htmlDir = join(dir, CACHE_HTML_DIRNAME);
  const entries = await listCachedEntries(htmlDir);

  let totalBytes = 0;
  for (const entry of entries) {
    totalBytes += entry.bytes;
  }

  return {
    cache_dir: dir,
    page_count: entries.length,
    total_bytes: totalBytes,
  };
}

function isStrictlyInside(rootDir: string, targetPath: string): boolean {
  const rel = relative(rootDir, targetPath);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

async function pruneEmptySubdirs(
  htmlDir: string,
  currentDir: string = htmlDir,
): Promise<void> {
  let entries;
  try {
    entries = await readdir(currentDir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException | null)?.code === "ENOENT") {
      return;
    }
    throw err;
  }

  for (const entry of entries) {
    if (entry.isSymbolicLink() || !entry.isDirectory()) {
      continue;
    }
    const childDir = join(currentDir, entry.name);
    if (!isStrictlyInside(htmlDir, childDir)) {
      continue;
    }
    await pruneEmptySubdirs(htmlDir, childDir);
    try {
      await rmdir(childDir);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | null)?.code;
      if (code !== "ENOTEMPTY" && code !== "ENOENT" && code !== "EEXIST") {
        throw err;
      }
    }
  }
}

const CACHE_PATH_HELP =
  'Use a relative cache path prefix inside the HTML cache such as "bsb/john" or "greek/3056".';

function validateClearPathPrefix(
  rawPrefix: string,
  htmlDir: string,
): { prefix: string; directoryOnly: boolean } {
  if (rawPrefix.includes("\0")) {
    throw new BibleHubError(
      "INVALID_CACHE_PATH",
      "Invalid cache path prefix: null bytes are not allowed",
      { help: CACHE_PATH_HELP },
    );
  }

  if (rawPrefix.includes("\\")) {
    throw new BibleHubError(
      "INVALID_CACHE_PATH",
      `Invalid cache path prefix "${rawPrefix}": backslashes are not allowed`,
      { help: CACHE_PATH_HELP },
    );
  }

  const trimmed = rawPrefix.trim();
  if (trimmed.length === 0) {
    throw new BibleHubError(
      "INVALID_CACHE_PATH",
      "Invalid cache path prefix: value must not be empty",
      { help: CACHE_PATH_HELP },
    );
  }

  if (
    trimmed.startsWith("/") ||
    isAbsolute(trimmed) ||
    /^[a-zA-Z]:/.test(trimmed)
  ) {
    throw new BibleHubError(
      "INVALID_CACHE_PATH",
      `Invalid cache path prefix "${rawPrefix}": absolute paths are not allowed`,
      { help: CACHE_PATH_HELP },
    );
  }

  const directoryOnly = trimmed.endsWith("/");
  const stripped = directoryOnly ? trimmed.slice(0, -1) : trimmed;
  if (stripped.length === 0) {
    throw new BibleHubError(
      "INVALID_CACHE_PATH",
      `Invalid cache path prefix "${rawPrefix}": path must not be empty`,
      { help: CACHE_PATH_HELP },
    );
  }

  const segments = stripped.split("/");
  for (const segment of segments) {
    if (segment.length === 0 || segment === "." || segment === "..") {
      throw new BibleHubError(
        "INVALID_CACHE_PATH",
        `Invalid cache path prefix "${rawPrefix}": path traversal or empty segments are not allowed`,
        { help: CACHE_PATH_HELP },
      );
    }
  }

  const normalized = segments.join("/");
  const resolvedTarget = resolve(htmlDir, normalized);
  if (!isStrictlyInside(htmlDir, resolvedTarget)) {
    throw new BibleHubError(
      "INVALID_CACHE_PATH",
      `Invalid cache path prefix "${rawPrefix}": path escapes cache root`,
      { help: CACHE_PATH_HELP },
    );
  }

  return { prefix: normalized, directoryOnly };
}

function matchesCachePrefix(
  entryKey: string,
  prefix: string,
  directoryOnly: boolean,
): boolean {
  if (directoryOnly) {
    return entryKey.startsWith(`${prefix}/`);
  }
  const normalizedWithoutGz =
    prefix.endsWith(".gz") && prefix.length > 3 ? prefix.slice(0, -3) : prefix;
  return (
    entryKey === normalizedWithoutGz ||
    entryKey === `${normalizedWithoutGz}.htm` ||
    entryKey.startsWith(`${normalizedWithoutGz}/`)
  );
}

export async function clearCache(
  options: ClearCacheOptions = {},
): Promise<ClearCacheResult> {
  const dir = resolveCacheDir(options);
  const htmlDir = join(dir, CACHE_HTML_DIRNAME);

  let normalizedPrefix: string | undefined;
  let directoryOnly = false;
  if (options.pathPrefix !== undefined) {
    const validated = validateClearPathPrefix(options.pathPrefix, htmlDir);
    normalizedPrefix = validated.prefix;
    directoryOnly = validated.directoryOnly;
  }

  const entries = await listCachedEntries(htmlDir);

  let removedCount = 0;
  let removedBytes = 0;

  for (const entry of entries) {
    if (
      normalizedPrefix !== undefined &&
      !matchesCachePrefix(entry.key, normalizedPrefix, directoryOnly)
    ) {
      continue;
    }
    if (!isStrictlyInside(htmlDir, entry.fullPath)) {
      continue;
    }
    try {
      await unlink(entry.fullPath);
      removedCount += 1;
      removedBytes += entry.bytes;
    } catch (err) {
      if ((err as NodeJS.ErrnoException | null)?.code !== "ENOENT") {
        throw err;
      }
    }
  }

  if (removedCount > 0) {
    await pruneEmptySubdirs(htmlDir);
  }

  return {
    cache_dir: dir,
    removed_count: removedCount,
    removed_bytes: removedBytes,
    ...(normalizedPrefix !== undefined
      ? { path_prefix: normalizedPrefix }
      : {}),
  };
}
