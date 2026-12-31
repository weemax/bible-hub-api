import { TRANSLATIONS } from "../core/translations.js";

export interface CommandArgumentSpec {
  name: string;
  required: boolean;
  description: string;
}

export interface CommandFlagSpec {
  name: string;
  aliases?: readonly string[];
  takesValue: boolean;
  repeatable?: boolean;
  valuePlaceholder?: string;
  defaultValue?: string;
  description: string;
}

export interface CommandSpec {
  name: string;
  summary: string;
  usage: string;
  arguments: readonly CommandArgumentSpec[];
  flags: readonly CommandFlagSpec[];
  examples: readonly string[];
  subcommands?: readonly CommandSpec[];
}

export interface EnvVarSpec {
  name: string;
  defaultValue: string;
  description: string;
}

export interface ExitCodeSpec {
  code: number;
  meaning: string;
}

export const CLI_NAME = "biblehub";
export const PACKAGE_NAME = "bible-hub-api";
export const PORTABLE_CLI_COMMAND = `npx -y ${PACKAGE_NAME}`;
export const CLI_DESCRIPTION =
  "Fetch and study Scripture passages, original-language analysis, lexicons, and concordances from BibleHub.";
export const SKILL_DESCRIPTION =
  `Read Scripture Passages in ${TRANSLATIONS.length} Translations, run Greek/Hebrew/Aramaic Verse Analysis with Interlinear Tokens, look up Strong's Number Lexicon Entries, and list Concordance Entry occurrences via the biblehub CLI. Use when studying Bible verses, comparing Translations, or analyzing original Greek, Hebrew, or Aramaic words.`;
export const DEFAULT_TRANSLATION = "BSB";

export const ENV_VARS: readonly EnvVarSpec[] = [
  {
    name: "BIBLEHUB_TRANSLATION",
    defaultValue: DEFAULT_TRANSLATION,
    description:
      "Default Translation slug or alias when --translation is omitted",
  },
  {
    name: "BIBLEHUB_CACHE_DIR",
    defaultValue: "XDG user cache directory",
    description:
      "Directory for the permanent gzipped raw-HTML cache (overrides XDG_CACHE_HOME)",
  },
];

export const EXIT_CODES: readonly ExitCodeSpec[] = [
  {
    code: 0,
    meaning: "Success (including idempotent no-ops and definitive empty states)",
  },
  {
    code: 1,
    meaning:
      "Runtime error (Passage or Strong's Number not found, unsupported Translation, parse failure, or upstream HTTP error)",
  },
  {
    code: 2,
    meaning:
      "Usage or validation error (unknown command or flag, missing argument, cross-chapter range, or invalid Passage or Strong's Number)",
  },
];

export const TOP_LEVEL_FLAGS: readonly CommandFlagSpec[] = [
  {
    name: "--json",
    takesValue: false,
    description: "Output structured JSON instead of TOON",
  },
  {
    name: "--version",
    aliases: ["-v", "-V"],
    takesValue: false,
    description: "Print the bare CLI version and exit",
  },
];

export const COMMANDS: readonly CommandSpec[] = [
  {
    name: "read",
    summary: "Read a chapter, verse, or single-chapter verse range",
    usage: 'biblehub read "<passage>" [--translation <slug>] [--parallel] [--refresh] [--json]',
    arguments: [
      {
        name: "passage",
        required: true,
        description:
          'Scripture Passage within a single chapter (e.g. "John 1", "John 1:1", "John 1:1-5", "Jude 4")',
      },
    ],
    flags: [
      {
        name: "--translation",
        aliases: ["-t"],
        takesValue: true,
        valuePlaceholder: "<slug>",
        defaultValue: "BIBLEHUB_TRANSLATION or bsb",
        description:
          "Translation slug or alias (e.g. bsb, niv, esv, nasb, nasb95, kjv)",
      },
      {
        name: "--parallel",
        takesValue: false,
        description:
          "Compare a single verse across all available translations side by side",
      },
      {
        name: "--refresh",
        takesValue: false,
        description:
          "Bypass the local cache, fetch fresh HTML from BibleHub, and update the cache",
      },
      {
        name: "--json",
        takesValue: false,
        description: "Output structured JSON instead of TOON",
      },
    ],
    examples: [
      'biblehub read "John 1"',
      'biblehub read "John 1:1-5" --translation esv',
      'biblehub read "John 1:1" --parallel',
      'biblehub read "Jude 4" --json',
    ],
  },
  {
    name: "analyze",
    summary:
      "Analyze a verse or passage into ordered original-language interlinear tokens",
    usage:
      'biblehub analyze "<passage>" [--include text,lexicon] [--word "<term>"] [--define] [--full] [--refresh] [--json]',
    arguments: [
      {
        name: "passage",
        required: true,
        description:
          'Scripture Passage within a single chapter (e.g. "John 1:1", "Genesis 1:1", "Daniel 2:4", "Jude 1", "John 1:1-3")',
      },
    ],
    flags: [
      {
        name: "--include",
        takesValue: true,
        repeatable: true,
        valuePlaceholder: "<views>",
        description:
          "Attach supplementary Verse Analysis views: text (critical manuscript texts), lexicon (Translation-aligned lexicon tables); comma-separated or repeated flags allowed",
      },
      {
        name: "--word",
        takesValue: true,
        valuePlaceholder: '"<term>"',
        description:
          'Filter interlinear tokens by English gloss, transliteration, or Greek/Hebrew script (case- and diacritic-insensitive)',
      },
      {
        name: "--define",
        takesValue: false,
        description:
          "Fetch and attach deduplicated Lexicon Entries for tokens matched by --word (requires --word; respects default lexicon truncation)",
      },
      {
        name: "--full",
        takesValue: false,
        description:
          "Disable the default 10-verse cap when analyzing longer ranges or full chapters",
      },
      {
        name: "--refresh",
        takesValue: false,
        description:
          "Bypass the local cache, fetch fresh HTML from BibleHub, and update the cache",
      },
      {
        name: "--json",
        takesValue: false,
        description: "Output structured JSON instead of TOON",
      },
    ],
    examples: [
      'biblehub analyze "John 1:1"',
      'biblehub analyze "John 1:1" --include text,lexicon',
      'biblehub analyze "Genesis 1:1" --include text',
      'biblehub analyze "John 1:1" --word "Word" --define',
      'biblehub analyze "Genesis 1:1" --word "bereshit" --define',
      'biblehub analyze "John 1:1-3" --json',
      'biblehub analyze "John 1" --full',
    ],
  },
  {
    name: "define",
    summary: "Look up a Lexicon Entry by Greek or Hebrew Strong's Number",
    usage:
      "biblehub define <strongs> [--section summary|strongs|helps|nas|lexicon|topical|all] [--full] [--refresh] [--json]",
    arguments: [
      {
        name: "strongs",
        required: true,
        description:
          "Strong's Number prefixed with G (Greek) or H (Hebrew/Aramaic), e.g. G3056, H7225, H1254a",
      },
    ],
    flags: [
      {
        name: "--section",
        takesValue: true,
        repeatable: true,
        valuePlaceholder: "<section>",
        description:
          "Return only the specified section(s) untruncated (summary, strongs, helps, nas, lexicon, topical, all; comma-separated or repeated flags allowed)",
      },
      {
        name: "--full",
        takesValue: false,
        description:
          "Return the complete untruncated Lexicon Entry without truncation hints",
      },
      {
        name: "--refresh",
        takesValue: false,
        description:
          "Bypass the local cache, fetch fresh HTML from BibleHub, and update the cache",
      },
      {
        name: "--json",
        takesValue: false,
        description: "Output structured JSON instead of TOON",
      },
    ],
    examples: [
      "biblehub define G3056",
      "biblehub define G3056 --section lexicon",
      "biblehub define H1254a",
      "biblehub define H7225 --full --json",
    ],
  },
  {
    name: "occurrences",
    summary:
      "List biblical occurrences of a Strong's Number with pagination and book filtering",
    usage:
      "biblehub occurrences <strongs> [--limit 25] [--offset 0] [--book <book>] [--refresh] [--json]",
    arguments: [
      {
        name: "strongs",
        required: true,
        description: "Greek or Hebrew Strong's Number (e.g. G3056, H7225)",
      },
    ],
    flags: [
      {
        name: "--limit",
        takesValue: true,
        valuePlaceholder: "<n>",
        defaultValue: "25",
        description: "Maximum number of occurrences to return (positive integer)",
      },
      {
        name: "--offset",
        takesValue: true,
        valuePlaceholder: "<n>",
        defaultValue: "0",
        description: "Number of occurrences to skip (non-negative integer)",
      },
      {
        name: "--book",
        takesValue: true,
        valuePlaceholder: "<book>",
        description:
          'Filter occurrences to a single canonical book (e.g. john, "1 cor", genesis)',
      },
      {
        name: "--refresh",
        takesValue: false,
        description:
          "Bypass the local cache, fetch fresh HTML from BibleHub, and update the cache",
      },
      {
        name: "--json",
        takesValue: false,
        description: "Output structured JSON instead of TOON",
      },
    ],
    examples: [
      "biblehub occurrences G3056",
      "biblehub occurrences G3056 --book john --limit 10",
      "biblehub occurrences H7225 --offset 25 --limit 25",
    ],
  },
  {
    name: "translations",
    summary:
      "List all supported BibleHub translations, testament coverage, and aliases",
    usage: "biblehub translations [--json]",
    arguments: [],
    flags: [
      {
        name: "--json",
        takesValue: false,
        description: "Output structured JSON instead of TOON",
      },
    ],
    examples: ["biblehub translations", "biblehub translations --json"],
  },
  {
    name: "cache",
    summary: "Inspect or purge the permanent local HTML cache",
    usage: "biblehub cache <status|clear> [flags]",
    arguments: [],
    flags: [
      {
        name: "--json",
        takesValue: false,
        description: "Output structured JSON instead of TOON",
      },
    ],
    subcommands: [
      {
        name: "status",
        summary: "Report cache directory path, cached page count, and total disk size",
        usage: "biblehub cache status [--json]",
        arguments: [],
        flags: [
          {
            name: "--json",
            takesValue: false,
            description: "Output structured JSON instead of TOON",
          },
        ],
        examples: [
          "biblehub cache status",
          "biblehub cache status --json",
        ],
      },
      {
        name: "clear",
        summary: "Remove all cached HTML pages or only entries matching a path prefix",
        usage: "biblehub cache clear [--path <prefix>] [--json]",
        arguments: [],
        flags: [
          {
            name: "--path",
            takesValue: true,
            valuePlaceholder: "<prefix>",
            description:
              'Delete only cached entries matching a relative path prefix (e.g. "bsb/john" or "greek/3056")',
          },
          {
            name: "--json",
            takesValue: false,
            description: "Output structured JSON instead of TOON",
          },
        ],
        examples: [
          "biblehub cache clear",
          "biblehub cache clear --path bsb/john",
          "biblehub cache clear --path greek/3056 --json",
        ],
      },
    ],
    examples: [
      "biblehub cache status",
      "biblehub cache clear",
      "biblehub cache clear --path bsb/john",
    ],
  },
  {
    name: "mcp",
    summary:
      "Start the stdio MCP server exposing read_passage, analyze_verse, define_strongs, and list_occurrences",
    usage: "biblehub mcp",
    arguments: [],
    flags: [],
    examples: ["biblehub mcp", "biblehub mcp --help"],
  },
];

export const HOME_NEXT_STEPS: readonly string[] = [
  'Run `biblehub read "John 1:1-5"` to read a passage in BSB',
  'Run `biblehub read "John 1:1" --parallel` to compare translations side by side',
  'Run `biblehub analyze "John 1:1"` to inspect Greek/Hebrew interlinear tokens',
  "Run `biblehub define G3056` to inspect a Greek or Hebrew Lexicon Entry",
  "Run `biblehub occurrences G3056` to list biblical occurrences of a Strong's Number",
  "Run `biblehub translations` to list supported translations and aliases",
  "Run `biblehub cache status` to inspect the local HTML cache",
  "Run `biblehub mcp` to start the stdio MCP server",
  "Run `biblehub read --help` for options and examples",
];

export function findCommandSpec(name: string): CommandSpec | undefined {
  return COMMANDS.find((cmd) => cmd.name === name);
}

export function findSubcommandSpec(
  parent: CommandSpec,
  name: string,
): CommandSpec | undefined {
  return parent.subcommands?.find((sub) => sub.name === name);
}

export function formatValidFlags(flags: readonly CommandFlagSpec[]): string {
  const names = flags.map((flag) => flag.name);
  if (names.length === 0) {
    return "--help always allowed";
  }
  return `${names.join(", ")} (--help always allowed)`;
}

export function buildCommandHelp(
  spec: CommandSpec,
  parentName?: string,
): Record<string, unknown> {
  const fullCommand = parentName
    ? `${CLI_NAME} ${parentName} ${spec.name}`
    : `${CLI_NAME} ${spec.name}`;
  return {
    command: fullCommand,
    summary: spec.summary,
    usage: spec.usage,
    ...(spec.subcommands && spec.subcommands.length > 0
      ? {
          subcommands: spec.subcommands.map((sub) => ({
            name: sub.name,
            summary: sub.summary,
            usage: sub.usage,
          })),
        }
      : {}),
    ...(spec.arguments.length > 0
      ? {
          arguments: spec.arguments.map((arg) => ({
            name: arg.name,
            required: arg.required,
            description: arg.description,
          })),
        }
      : { arguments: [] }),
    flags: [
      ...spec.flags.map((flag) => {
        const names =
          flag.aliases && flag.aliases.length > 0
            ? [flag.name, ...flag.aliases].join(", ")
            : flag.name;
        return {
          flag: flag.valuePlaceholder
            ? `${names} ${flag.valuePlaceholder}`
            : names,
          ...(flag.defaultValue !== undefined
            ? { default: flag.defaultValue }
            : {}),
          description: flag.description,
        };
      }),
      {
        flag: "--help",
        description: "Show concise help for this command",
      },
    ],
    examples: [...spec.examples],
  };
}

export function buildTopLevelHelp(): Record<string, unknown> {
  return {
    command: CLI_NAME,
    description: CLI_DESCRIPTION,
    usage: `${CLI_NAME} <command> [args] [flags]`,
    commands: COMMANDS.map((cmd) => ({
      name: cmd.name,
      summary: cmd.summary,
      usage: cmd.usage,
    })),
    flags: [
      ...TOP_LEVEL_FLAGS.map((flag) => ({
        flag: flag.aliases
          ? [flag.name, ...flag.aliases].join(", ")
          : flag.name,
        description: flag.description,
      })),
      {
        flag: "--help, -h",
        description: "Show concise command overview",
      },
    ],
  };
}
