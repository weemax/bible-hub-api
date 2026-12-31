import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface LiveCacheSession {
  readonly dir: string;
  readonly env: NodeJS.ProcessEnv;
  readonly cleanup: () => void;
}

/**
 * Creates an isolated temporary BIBLEHUB_CACHE_DIR for live smoke runs and
 * registers a process exit fallback so the temp directory is always removed
 * even on unhandled errors or early exits.
 */
export function createLiveCacheSession(
  prefix = "biblehub-live-cache-",
): LiveCacheSession {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  let cleaned = false;

  const cleanup = (): void => {
    if (cleaned) {
      return;
    }
    cleaned = true;
    process.off("exit", onExit);
    rmSync(dir, { recursive: true, force: true });
  };

  const onExit = (): void => {
    cleanup();
  };

  process.on("exit", onExit);

  return {
    dir,
    env: { BIBLEHUB_CACHE_DIR: dir },
    cleanup,
  };
}

/**
 * Executes an async callback with an isolated temporary BIBLEHUB_CACHE_DIR
 * and guarantees cleanup in `finally` even if the callback rejects.
 */
export async function withLiveCache<T>(
  fn: (session: LiveCacheSession) => Promise<T>,
  prefix?: string,
): Promise<T> {
  const session = createLiveCacheSession(prefix);
  try {
    return await fn(session);
  } finally {
    session.cleanup();
  }
}

/**
 * Asserts an invariant against live BibleHub responses and reports a clear,
 * actionable upstream HTML drift diagnostic if the invariant fails.
 */
export function assertDrift(
  condition: unknown,
  context: string,
  diagnostic: string,
): asserts condition {
  if (!condition) {
    assert.fail(
      `BibleHub HTML drift detected [${context}]: ${diagnostic}. ` +
        "Inspect live BibleHub markup and update parsers/fixtures if upstream HTML changed.",
    );
  }
}
