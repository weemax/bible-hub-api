import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { encode } from "@toon-format/toon";
import { z } from "zod";
import {
  ANALYZE_INCLUDE_VIEWS,
  analyzePassage,
  BibleHubError,
  defineStrongs,
  isBibleHubError,
  LEXICON_SECTIONS,
  listOccurrences,
  readParallelPassage,
  readPassage,
} from "../core/index.js";
import type { CoreOptions } from "../core/types.js";
import { VERSION } from "../version.js";

export type DiagnosticWriter = (chunk: string) => void;

export interface BibleHubMcpServerOptions extends CoreOptions {
  stderr?: DiagnosticWriter;
}

export interface McpErrorPayload {
  error: {
    code: string;
    message: string;
    help?: string;
  };
}

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  idempotentHint: true,
  openWorldHint: true,
} as const;

const INCLUDE_ENUM = z.enum(
  ANALYZE_INCLUDE_VIEWS as [
    (typeof ANALYZE_INCLUDE_VIEWS)[number],
    ...(typeof ANALYZE_INCLUDE_VIEWS)[number][],
  ],
);

const SECTION_ENUM = z.enum(
  LEXICON_SECTIONS as [
    (typeof LEXICON_SECTIONS)[number],
    ...(typeof LEXICON_SECTIONS)[number][],
  ],
);

export function formatToon(data: unknown): string {
  return encode(data);
}

function extractCoreOptions(
  options: BibleHubMcpServerOptions,
  refresh?: boolean,
): CoreOptions {
  return {
    ...(options.fetch !== undefined ? { fetch: options.fetch } : {}),
    ...(options.baseUrl !== undefined ? { baseUrl: options.baseUrl } : {}),
    ...(options.userAgent !== undefined
      ? { userAgent: options.userAgent }
      : {}),
    ...(options.cacheDir !== undefined ? { cacheDir: options.cacheDir } : {}),
    ...(options.env !== undefined ? { env: options.env } : {}),
    ...(options.homeDir !== undefined ? { homeDir: options.homeDir } : {}),
    ...(options.maxConcurrency !== undefined
      ? { maxConcurrency: options.maxConcurrency }
      : {}),
    ...(options.maxRetries !== undefined
      ? { maxRetries: options.maxRetries }
      : {}),
    ...(options.retryBaseDelayMs !== undefined
      ? { retryBaseDelayMs: options.retryBaseDelayMs }
      : {}),
    ...(options.retryMaxDelayMs !== undefined
      ? { retryMaxDelayMs: options.retryMaxDelayMs }
      : {}),
    ...(options.sleep !== undefined ? { sleep: options.sleep } : {}),
    ...(refresh !== undefined
      ? { refresh }
      : options.refresh !== undefined
        ? { refresh: options.refresh }
        : {}),
  };
}

function toSuccessResult<T extends object>(payload: T) {
  const structuredContent = payload as unknown as Record<string, unknown>;
  return {
    content: [{ type: "text" as const, text: formatToon(payload) }],
    structuredContent,
  };
}

function toErrorResult(errorPayload: McpErrorPayload) {
  const structuredContent = errorPayload as unknown as Record<string, unknown>;
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: formatToon(errorPayload) }],
    structuredContent,
  };
}

async function runTool<T extends object>(
  stderr: DiagnosticWriter,
  fn: () => Promise<T>,
) {
  try {
    const result = await fn();
    return toSuccessResult(result);
  } catch (err) {
    if (isBibleHubError(err)) {
      const errorPayload: McpErrorPayload = {
        error: {
          code: err.code,
          message: err.message,
          ...(err.help !== undefined ? { help: err.help } : {}),
        },
      };
      return toErrorResult(errorPayload);
    }

    const detail = err instanceof Error ? err.message : String(err);
    stderr(`biblehub mcp internal error: ${detail}\n`);
    const errorPayload: McpErrorPayload = {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected internal error occurred",
        help: "Retry the tool call; if the issue persists, check the tool arguments.",
      },
    };
    return toErrorResult(errorPayload);
  }
}

export function createBibleHubMcpServer(
  options: BibleHubMcpServerOptions = {},
): McpServer {
  const stderr: DiagnosticWriter =
    options.stderr ?? ((chunk: string) => process.stderr.write(chunk));

  const server = new McpServer({
    name: "biblehub",
    version: VERSION,
  });

  server.registerTool(
    "read_passage",
    {
      description:
        "Read a single-chapter Scripture Passage (full chapter, single verse, or verse range) in a chosen Translation, or compare a single verse across all BibleHub translations with parallel=true.",
      inputSchema: {
        passage: z
          .string()
          .describe(
            'Scripture Passage within a single chapter (e.g. "John 1", "John 1:1", "John 1:1-5", "Jude 4")',
          ),
        translation: z
          .string()
          .optional()
          .describe(
            "Translation slug or alias (e.g. bsb, niv, esv, nasb, nasb95, kjv). Defaults to BIBLEHUB_TRANSLATION or bsb.",
          ),
        parallel: z
          .boolean()
          .optional()
          .describe(
            "Compare a single verse across all available BibleHub translations side by side (cannot be combined with translation).",
          ),
        refresh: z
          .boolean()
          .optional()
          .describe(
            "Bypass the local HTML cache, fetch fresh HTML from BibleHub, and update the cache.",
          ),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ passage, translation, parallel, refresh }) =>
      runTool(stderr, async () => {
        if (parallel && translation !== undefined) {
          throw new BibleHubError(
            "INVALID_ARGUMENT",
            "Cannot combine parallel=true with translation",
            {
              help: "Pass either parallel=true to compare all translations or translation to read a single translation.",
            },
          );
        }

        const coreOptions = extractCoreOptions(options, refresh);
        if (parallel) {
          return readParallelPassage(passage, coreOptions);
        }

        return readPassage(passage, {
          ...coreOptions,
          ...(translation !== undefined ? { translation } : {}),
        });
      }),
  );

  server.registerTool(
    "analyze_verse",
    {
      description:
        "Analyze a verse or single-chapter verse range into ordered original-language Greek, Hebrew, or Biblical Aramaic Interlinear Tokens, with optional critical texts, verse lexicon tables, word filtering, and deduplicated Lexicon Entry definitions.",
      inputSchema: {
        passage: z
          .string()
          .describe(
            'Scripture Passage within a single chapter (e.g. "John 1:1", "Genesis 1:1", "Daniel 2:4", "John 1:1-3")',
          ),
        include: z
          .union([z.array(INCLUDE_ENUM), z.string()])
          .optional()
          .describe(
            'Supplementary views to attach: "text" (critical Greek/Hebrew editions) and/or "lexicon" (NASB/KJV verse lexicon tables). Accepts an array or comma-separated string.',
          ),
        word: z
          .string()
          .optional()
          .describe(
            "Filter Interlinear Tokens by English gloss, transliteration, or Greek/Hebrew script (case- and diacritic-insensitive).",
          ),
        define: z
          .boolean()
          .optional()
          .describe(
            "Fetch and attach deduplicated Lexicon Entries for tokens matched by word (requires word).",
          ),
        full: z
          .boolean()
          .optional()
          .describe(
            "Disable the default 10-verse cap when analyzing longer ranges or full chapters.",
          ),
        refresh: z
          .boolean()
          .optional()
          .describe(
            "Bypass the local HTML cache, fetch fresh HTML from BibleHub, and update the cache.",
          ),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ passage, include, word, define, full, refresh }) =>
      runTool(stderr, () =>
        analyzePassage(passage, {
          ...extractCoreOptions(options, refresh),
          ...(include !== undefined ? { include } : {}),
          ...(word !== undefined ? { word } : {}),
          ...(define !== undefined ? { define } : {}),
          ...(full !== undefined ? { full } : {}),
        }),
      ),
  );

  server.registerTool(
    "define_strongs",
    {
      description:
        "Look up a Lexicon Entry by Greek (G) or Hebrew/Aramaic (H) Strong's Number (e.g. G3056, H7225, H1254a), returning Lexical Summary, Strong's Exhaustive Concordance, HELPS Word-studies, NAS Exhaustive Concordance, scholarly lexicon (Thayer's/BDB), and Topical Lexicon.",
      inputSchema: {
        strongs: z
          .string()
          .describe(
            "Strong's Number prefixed with G (Greek) or H (Hebrew/Aramaic), optionally with a homograph suffix (e.g. G3056, H7225, H1254a).",
          ),
        section: z
          .union([SECTION_ENUM, z.array(SECTION_ENUM), z.string()])
          .optional()
          .describe(
            "Return only specific section(s) untruncated: summary, strongs, helps, nas, lexicon, topical, or all (accepts a single value, array, or comma-separated string).",
          ),
        full: z
          .boolean()
          .optional()
          .describe(
            "Return the complete untruncated Lexicon Entry without default ~1,000-char scholarly/topical truncation.",
          ),
        refresh: z
          .boolean()
          .optional()
          .describe(
            "Bypass the local HTML cache, fetch fresh HTML from BibleHub, and update the cache.",
          ),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ strongs, section, full, refresh }) =>
      runTool(stderr, () =>
        defineStrongs(strongs, {
          ...extractCoreOptions(options, refresh),
          ...(section !== undefined ? { section } : {}),
          ...(full !== undefined ? { full } : {}),
        }),
      ),
  );

  server.registerTool(
    "list_occurrences",
    {
      description:
        "List biblical occurrences (Concordance Entry) for a Greek or Hebrew Strong's Number with pagination and optional book filtering.",
      inputSchema: {
        strongs: z
          .string()
          .describe(
            "Greek or Hebrew Strong's Number (e.g. G3056, H7225).",
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe(
            "Maximum number of occurrences to return per page (positive integer, default 25).",
          ),
        offset: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe(
            "Number of occurrences to skip for pagination (non-negative integer, default 0).",
          ),
        book: z
          .string()
          .optional()
          .describe(
            'Filter occurrences to a single canonical book (e.g. "john", "1 cor", "genesis").',
          ),
        refresh: z
          .boolean()
          .optional()
          .describe(
            "Bypass the local HTML cache, fetch fresh HTML from BibleHub, and update the cache.",
          ),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ strongs, limit, offset, book, refresh }) =>
      runTool(stderr, () =>
        listOccurrences(strongs, {
          ...extractCoreOptions(options, refresh),
          ...(limit !== undefined ? { limit } : {}),
          ...(offset !== undefined ? { offset } : {}),
          ...(book !== undefined ? { book } : {}),
        }),
      ),
  );

  return server;
}

export async function startMcpServer(
  options: BibleHubMcpServerOptions = {},
): Promise<McpServer> {
  const server = createBibleHubMcpServer(options);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  return server;
}
