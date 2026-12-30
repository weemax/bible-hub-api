import { type CommandFlagSpec, formatValidFlags } from "./guidance.js";

export type ParsedFlagValue = boolean | string;

export interface ParseArgsSuccess {
  ok: true;
  positionals: string[];
  flags: Record<string, ParsedFlagValue>;
  helpRequested: boolean;
  json: boolean;
}

export interface ParseArgsFailure {
  ok: false;
  error: string;
  help: string;
  json: boolean;
}

export type ParseArgsResult = ParseArgsSuccess | ParseArgsFailure;

function isHelpFlag(token: string): boolean {
  return token === "--help" || token === "-h";
}

function hasJsonFlag(argv: readonly string[]): boolean {
  for (const token of argv) {
    if (token === "--") {
      break;
    }
    if (token === "--json") {
      return true;
    }
  }
  return false;
}

export function parseCommandArgs(
  commandLabel: string,
  argv: readonly string[],
  allowedFlags: readonly CommandFlagSpec[],
): ParseArgsResult {
  const jsonRequested = hasJsonFlag(argv);
  const lookup = new Map<string, CommandFlagSpec>();
  for (const spec of allowedFlags) {
    lookup.set(spec.name, spec);
    if (spec.aliases) {
      for (const alias of spec.aliases) {
        lookup.set(alias, spec);
      }
    }
  }

  const positionals: string[] = [];
  const flags: Record<string, ParsedFlagValue> = {};
  let helpRequested = false;
  let endOfFlags = false;

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;

    if (endOfFlags) {
      positionals.push(token);
      continue;
    }

    if (token === "--") {
      endOfFlags = true;
      continue;
    }

    if (isHelpFlag(token)) {
      helpRequested = true;
      continue;
    }

    if (token.startsWith("-") && token !== "-") {
      const eqIndex = token.indexOf("=");
      const flagToken = eqIndex === -1 ? token : token.slice(0, eqIndex);
      const inlineValue = eqIndex === -1 ? undefined : token.slice(eqIndex + 1);

      const spec = lookup.get(flagToken);
      if (!spec) {
        return {
          ok: false,
          error: `unknown flag ${flagToken} for \`${commandLabel}\``,
          help: `valid flags for \`${commandLabel}\`: ${formatValidFlags(allowedFlags)}`,
          json: jsonRequested,
        };
      }

      const key = spec.name.replace(/^--/, "");

      if (!spec.takesValue) {
        if (inlineValue !== undefined) {
          return {
            ok: false,
            error: `flag ${flagToken} does not take a value`,
            help: `valid flags for \`${commandLabel}\`: ${formatValidFlags(allowedFlags)}`,
            json: jsonRequested,
          };
        }
        flags[key] = true;
        continue;
      }

      if (inlineValue !== undefined) {
        if (inlineValue.length === 0) {
          return {
            ok: false,
            error: `missing value for flag ${flagToken}`,
            help: `valid flags for \`${commandLabel}\`: ${formatValidFlags(allowedFlags)}`,
            json: jsonRequested,
          };
        }
        flags[key] = inlineValue;
        continue;
      }

      const next = argv[i + 1];
      if (
        next === undefined ||
        next.length === 0 ||
        (next.startsWith("-") && next !== "-")
      ) {
        return {
          ok: false,
          error: `missing value for flag ${flagToken}`,
          help: `valid flags for \`${commandLabel}\`: ${formatValidFlags(allowedFlags)}`,
          json: jsonRequested,
        };
      }
      flags[key] = next;
      i += 1;
      continue;
    }

    positionals.push(token);
  }

  return {
    ok: true,
    positionals,
    flags,
    helpRequested,
    json: Boolean(flags["json"]),
  };
}
