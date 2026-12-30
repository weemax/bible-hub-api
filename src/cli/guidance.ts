export interface CommandArgumentSpec {
  name: string;
  required: boolean;
  description: string;
}

export interface CommandFlagSpec {
  name: string;
  aliases?: readonly string[];
  takesValue: boolean;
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
}

export const CLI_NAME = "biblehub";
export const CLI_DESCRIPTION =
  "Fetch and study Scripture passages, original-language analysis, lexicons, and concordances from BibleHub.";
export const DEFAULT_TRANSLATION = "BSB";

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
    usage: 'biblehub read "<passage>" [--translation <slug>] [--refresh] [--json]',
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
      'biblehub read "Jude 4" --json',
    ],
  },
  {
    name: "analyze",
    summary:
      "Analyze a verse or passage into ordered original-language interlinear tokens",
    usage: 'biblehub analyze "<passage>" [--full] [--refresh] [--json]',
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
      'biblehub analyze "Genesis 1:1"',
      'biblehub analyze "John 1:1-3" --json',
      'biblehub analyze "John 1" --full',
    ],
  },
];

export const HOME_NEXT_STEPS: readonly string[] = [
  'Run `biblehub read "John 1:1-5"` to read a passage in BSB',
  'Run `biblehub analyze "John 1:1"` to inspect Greek/Hebrew interlinear tokens',
  "Run `biblehub read --help` for options and examples",
];

export function findCommandSpec(name: string): CommandSpec | undefined {
  return COMMANDS.find((cmd) => cmd.name === name);
}

export function formatValidFlags(flags: readonly CommandFlagSpec[]): string {
  const names = flags.map((flag) => flag.name);
  if (names.length === 0) {
    return "--help always allowed";
  }
  return `${names.join(", ")} (--help always allowed)`;
}

export function buildCommandHelp(spec: CommandSpec): Record<string, unknown> {
  return {
    command: `${CLI_NAME} ${spec.name}`,
    summary: spec.summary,
    usage: spec.usage,
    arguments: spec.arguments.map((arg) => ({
      name: arg.name,
      required: arg.required,
      description: arg.description,
    })),
    flags: [
      ...spec.flags.map((flag) => ({
        flag: flag.valuePlaceholder
          ? `${flag.name} ${flag.valuePlaceholder}`
          : flag.name,
        ...(flag.defaultValue !== undefined
          ? { default: flag.defaultValue }
          : {}),
        description: flag.description,
      })),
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
