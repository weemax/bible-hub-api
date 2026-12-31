import { homedir } from "node:os";
import { resolve } from "node:path";
import { analyzePassage } from "../core/analyze.js";
import { clearCache, getCacheStatus } from "../core/cache.js";
import { listOccurrences } from "../core/concordance.js";
import { isBibleHubError } from "../core/errors.js";
import { defineStrongs } from "../core/lexicon.js";
import { extractCoreOptions } from "../core/options.js";
import { readParallelPassage, readPassage } from "../core/passage.js";
import { listTranslations, resolveTranslation } from "../core/translations.js";
import type { CoreOptions } from "../core/types.js";
import { VERSION } from "../version.js";
import { parseCommandArgs } from "./args.js";
import {
  buildCommandHelp,
  buildTopLevelHelp,
  CLI_DESCRIPTION,
  CLI_NAME,
  COMMANDS,
  DEFAULT_TRANSLATION,
  findCommandSpec,
  findSubcommandSpec,
  HOME_NEXT_STEPS,
  TOP_LEVEL_FLAGS,
} from "./guidance.js";
import {
  formatCliConcordanceHelp,
  formatCliError,
  formatCliLexiconHelp,
  formatCliPassageAnalysisHelp,
} from "./hints.js";
import {
  collapseHomePath,
  type OutputWriter,
  writeStructured,
} from "./output.js";

export interface CliDependencies extends CoreOptions {
  stdout?: OutputWriter;
  stderr?: OutputWriter;
  binPath?: string;
}

function writeError(
  stdout: OutputWriter,
  asJson: boolean,
  error: string,
  options: { code?: string; help?: string } = {},
): void {
  const payload: Record<string, unknown> = {
    error,
    ...(options.code ? { code: options.code } : {}),
    ...(options.help ? { help: options.help } : {}),
  };
  writeStructured(stdout, payload, asJson);
}

function handleCliError(
  err: unknown,
  stdout: OutputWriter,
  stderr: OutputWriter,
  asJson: boolean,
): number {
  if (isBibleHubError(err)) {
    const formatted = formatCliError(err);
    writeError(stdout, asJson, formatted.message, {
      code: err.code,
      help: formatted.help,
    });
    return err.exitCode;
  }

  const detail = err instanceof Error ? err.message : String(err);
  stderr(`biblehub internal error: ${detail}\n`);
  writeError(stdout, asJson, "An unexpected internal error occurred", {
    help: "Retry the command; if the issue persists, report it with the command arguments.",
  });
  return 1;
}

function resolveDefaultTranslationLabel(env: NodeJS.ProcessEnv): string {
  try {
    return resolveTranslation(undefined, env).code;
  } catch {
    return env["BIBLEHUB_TRANSLATION"]?.trim() || DEFAULT_TRANSLATION;
  }
}

export async function runCli(
  argv: readonly string[],
  deps: CliDependencies = {},
): Promise<number> {
  const stdout: OutputWriter =
    deps.stdout ?? ((chunk: string) => process.stdout.write(chunk));
  const stderr: OutputWriter =
    deps.stderr ?? ((chunk: string) => process.stderr.write(chunk));
  const homeDir = deps.homeDir ?? homedir();
  const env = deps.env ?? process.env;
  const rawBinPath = deps.binPath ?? process.argv[1] ?? CLI_NAME;
  const resolvedBinPath =
    rawBinPath === CLI_NAME ? CLI_NAME : resolve(rawBinPath);

  if (
    argv.length === 1 &&
    (argv[0] === "-v" || argv[0] === "-V" || argv[0] === "--version")
  ) {
    stdout(`${VERSION}\n`);
    return 0;
  }

  let hoistedJson = false;
  let effectiveArgv = argv;
  if (effectiveArgv[0] === "--json") {
    let jsonPrefixLen = 0;
    while (effectiveArgv[jsonPrefixLen] === "--json") {
      jsonPrefixLen += 1;
    }
    const rest = effectiveArgv.slice(jsonPrefixLen);
    if (rest.length > 0 && !rest[0]!.startsWith("-")) {
      hoistedJson = true;
      effectiveArgv = rest;
    }
  }

  const first = effectiveArgv[0];

  if (first === undefined || first.startsWith("-")) {
    const parsed = parseCommandArgs(CLI_NAME, effectiveArgv, TOP_LEVEL_FLAGS);
    if (!parsed.ok) {
      writeError(stdout, parsed.json || hoistedJson, parsed.error, {
        help: parsed.help,
      });
      return 2;
    }

    const asJson = parsed.json || hoistedJson;

    if (parsed.positionals.length > 0) {
      const commandNames = COMMANDS.map((cmd) => cmd.name).join(", ");
      writeError(
        stdout,
        asJson,
        `unexpected argument${parsed.positionals.length > 1 ? "s" : ""}: ${parsed.positionals.join(" ")}`,
        {
          help: `valid commands: ${commandNames} (run \`${CLI_NAME} --help\` for usage)`,
        },
      );
      return 2;
    }

    if (parsed.helpRequested) {
      writeStructured(stdout, buildTopLevelHelp(), asJson);
      return 0;
    }

    if (parsed.flags["version"]) {
      stdout(`${VERSION}\n`);
      return 0;
    }

    const cacheStatus = await getCacheStatus({
      cacheDir: deps.cacheDir,
      env,
      homeDir,
    });

    const homeView = {
      bin: collapseHomePath(resolvedBinPath, homeDir),
      description: CLI_DESCRIPTION,
      default_translation: resolveDefaultTranslationLabel(env),
      cache: {
        dir: collapseHomePath(cacheStatus.cache_dir, homeDir),
        pages: cacheStatus.page_count,
        bytes: cacheStatus.total_bytes,
      },
      help: [...HOME_NEXT_STEPS],
    };
    writeStructured(stdout, homeView, asJson);
    return 0;
  }

  const spec = findCommandSpec(first);
  if (!spec) {
    const asJson = hoistedJson || effectiveArgv.includes("--json");
    const commandNames = COMMANDS.map((cmd) => cmd.name).join(", ");
    writeError(stdout, asJson, `unknown command \`${first}\``, {
      help: `valid commands: ${commandNames} (run \`${CLI_NAME} --help\` for usage)`,
    });
    return 2;
  }

  if (spec.subcommands && spec.subcommands.length > 0) {
    const subToken = effectiveArgv[1];
    if (subToken === undefined || subToken.startsWith("-")) {
      const parentParsed = parseCommandArgs(
        spec.name,
        effectiveArgv.slice(1),
        spec.flags,
      );
      if (!parentParsed.ok) {
        writeError(stdout, parentParsed.json || hoistedJson, parentParsed.error, {
          help: parentParsed.help,
        });
        return 2;
      }
      const parentAsJson = parentParsed.json || hoistedJson;
      const subNames = spec.subcommands.map((sub) => sub.name).join(", ");
      if (parentParsed.positionals.length > 0) {
        writeError(
          stdout,
          parentAsJson,
          `unexpected argument${parentParsed.positionals.length > 1 ? "s" : ""} for \`${spec.name}\`: ${parentParsed.positionals.join(" ")}`,
          {
            help: `valid subcommands for \`${spec.name}\`: ${subNames} (run \`${CLI_NAME} ${spec.name} --help\` for usage)`,
          },
        );
        return 2;
      }
      if (parentParsed.helpRequested) {
        writeStructured(stdout, buildCommandHelp(spec), parentAsJson);
        return 0;
      }
      writeError(stdout, parentAsJson, `missing subcommand for \`${spec.name}\``, {
        help: `valid subcommands for \`${spec.name}\`: ${subNames} (run \`${CLI_NAME} ${spec.name} --help\` for usage)`,
      });
      return 2;
    }

    const subSpec = findSubcommandSpec(spec, subToken);
    if (!subSpec) {
      const asJson = hoistedJson || effectiveArgv.slice(1).includes("--json");
      const subNames = spec.subcommands.map((sub) => sub.name).join(", ");
      writeError(
        stdout,
        asJson,
        `unknown subcommand \`${subToken}\` for \`${spec.name}\``,
        {
          help: `valid subcommands for \`${spec.name}\`: ${subNames} (run \`${CLI_NAME} ${spec.name} --help\` for usage)`,
        },
      );
      return 2;
    }

    const subLabel = `${spec.name} ${subSpec.name}`;
    const subParsed = parseCommandArgs(
      subLabel,
      effectiveArgv.slice(2),
      subSpec.flags,
    );
    if (!subParsed.ok) {
      writeError(stdout, subParsed.json || hoistedJson, subParsed.error, {
        help: subParsed.help,
      });
      return 2;
    }
    const subAsJson = subParsed.json || hoistedJson;

    if (subParsed.helpRequested) {
      writeStructured(
        stdout,
        buildCommandHelp(subSpec, spec.name),
        subAsJson,
      );
      return 0;
    }

    try {
      if (spec.name === "cache" && subSpec.name === "status") {
        if (subParsed.positionals.length > 0) {
          writeError(
            stdout,
            subAsJson,
            `unexpected argument for \`cache status\`: ${subParsed.positionals.join(" ")}`,
            { help: `Usage: ${subSpec.usage}` },
          );
          return 2;
        }
        const status = await getCacheStatus({
          cacheDir: deps.cacheDir,
          env: deps.env,
          homeDir: deps.homeDir,
        });
        writeStructured(stdout, status, subAsJson);
        return 0;
      }

      if (spec.name === "cache" && subSpec.name === "clear") {
        if (subParsed.positionals.length > 0) {
          writeError(
            stdout,
            subAsJson,
            `unexpected argument for \`cache clear\`: ${subParsed.positionals.join(" ")}`,
            {
              help: `Use \`--path <prefix>\` to clear a specific cache prefix (Usage: ${subSpec.usage})`,
            },
          );
          return 2;
        }
        const pathPrefix =
          typeof subParsed.flags["path"] === "string"
            ? subParsed.flags["path"]
            : undefined;
        const result = await clearCache({
          cacheDir: deps.cacheDir,
          env: deps.env,
          homeDir: deps.homeDir,
          pathPrefix,
        });
        const payload: Record<string, unknown> = { ...result };
        if (result.removed_count === 0) {
          payload["message"] = result.path_prefix
            ? `No cached entries matched path prefix "${result.path_prefix}" (no-op)`
            : "Cache is already empty (no-op)";
        }
        writeStructured(stdout, payload, subAsJson);
        return 0;
      }

      writeError(stdout, subAsJson, `unknown subcommand \`${subLabel}\``);
      return 2;
    } catch (err) {
      return handleCliError(err, stdout, stderr, subAsJson);
    }
  }

  const parsed = parseCommandArgs(spec.name, effectiveArgv.slice(1), spec.flags);
  if (!parsed.ok) {
    writeError(stdout, parsed.json || hoistedJson, parsed.error, {
      help: parsed.help,
    });
    return 2;
  }
  const asJson = parsed.json || hoistedJson;

  if (parsed.helpRequested) {
    writeStructured(stdout, buildCommandHelp(spec), asJson);
    return 0;
  }

  try {
    if (spec.name === "read") {
      if (parsed.positionals.length === 0) {
        writeError(stdout, asJson, "missing required <passage> argument", {
          help: `Usage: ${spec.usage}`,
        });
        return 2;
      }

      if (parsed.positionals.length > 1) {
        writeError(
          stdout,
          asJson,
          `unexpected extra arguments for \`read\`: ${parsed.positionals.slice(1).join(" ")}`,
          {
            help: `Wrap multi-word passages in quotes, e.g. \`biblehub read "${parsed.positionals.join(" ")}"\`.`,
          },
        );
        return 2;
      }

      const translationFlag = parsed.flags["translation"];
      const parallelFlag = Boolean(parsed.flags["parallel"]);

      if (parallelFlag && typeof translationFlag === "string") {
        writeError(
          stdout,
          asJson,
          "cannot combine --parallel with --translation",
          {
            help: 'Use either `--parallel` to compare all translations or `--translation <slug>` to read a single translation.',
          },
        );
        return 2;
      }

      const sharedCoreOptions = extractCoreOptions(deps, {
        env,
        refresh: Boolean(parsed.flags["refresh"]),
      });

      if (parallelFlag) {
        const parallel = await readParallelPassage(
          parsed.positionals[0]!,
          sharedCoreOptions,
        );
        writeStructured(stdout, parallel, asJson);
        return 0;
      }

      const passage = await readPassage(parsed.positionals[0]!, {
        ...sharedCoreOptions,
        ...(typeof translationFlag === "string"
          ? { translation: translationFlag }
          : {}),
      });
      writeStructured(stdout, passage, asJson);
      return 0;
    }

    if (spec.name === "analyze") {
      if (parsed.positionals.length === 0) {
        writeError(stdout, asJson, "missing required <passage> argument", {
          help: `Usage: ${spec.usage}`,
        });
        return 2;
      }

      if (parsed.positionals.length > 1) {
        writeError(
          stdout,
          asJson,
          `unexpected extra arguments for \`analyze\`: ${parsed.positionals.slice(1).join(" ")}`,
          {
            help: `Wrap multi-word passages in quotes, e.g. \`biblehub analyze "${parsed.positionals.join(" ")}"\`.`,
          },
        );
        return 2;
      }

      const includeFlag = parsed.flags["include"];
      const wordFlag = parsed.flags["word"];
      const includeOption =
        typeof includeFlag === "string" || Array.isArray(includeFlag)
          ? includeFlag
          : undefined;
      const defineOption = Boolean(parsed.flags["define"]);
      const analysis = await analyzePassage(parsed.positionals[0]!, {
        ...extractCoreOptions(deps, {
          env,
          refresh: Boolean(parsed.flags["refresh"]),
        }),
        ...(includeOption !== undefined ? { include: includeOption } : {}),
        ...(typeof wordFlag === "string" ? { word: wordFlag } : {}),
        define: defineOption,
        full: Boolean(parsed.flags["full"]),
      });
      writeStructured(
        stdout,
        formatCliPassageAnalysisHelp(analysis, {
          include: includeOption,
          define: defineOption,
        }),
        asJson,
      );
      return 0;
    }

    if (spec.name === "define") {
      if (parsed.positionals.length === 0) {
        writeError(stdout, asJson, "missing required <strongs> argument", {
          help: `Usage: ${spec.usage}`,
        });
        return 2;
      }

      if (parsed.positionals.length > 1) {
        writeError(
          stdout,
          asJson,
          `unexpected extra arguments for \`define\`: ${parsed.positionals.slice(1).join(" ")}`,
          {
            help: `Usage: ${spec.usage}`,
          },
        );
        return 2;
      }

      const sectionFlag = parsed.flags["section"];
      const entry = await defineStrongs(parsed.positionals[0]!, {
        ...extractCoreOptions(deps, {
          env,
          refresh: Boolean(parsed.flags["refresh"]),
        }),
        full: Boolean(parsed.flags["full"]),
        ...(typeof sectionFlag === "string" || Array.isArray(sectionFlag)
          ? { section: sectionFlag }
          : {}),
      });
      writeStructured(stdout, formatCliLexiconHelp(entry), asJson);
      return 0;
    }

    if (spec.name === "occurrences") {
      if (parsed.positionals.length === 0) {
        writeError(stdout, asJson, "missing required <strongs> argument", {
          help: `Usage: ${spec.usage}`,
        });
        return 2;
      }

      if (parsed.positionals.length > 1) {
        writeError(
          stdout,
          asJson,
          `unexpected extra arguments for \`occurrences\`: ${parsed.positionals.slice(1).join(" ")}`,
          {
            help: `Usage: ${spec.usage}`,
          },
        );
        return 2;
      }

      const rawLimit = parsed.flags["limit"];
      let limit: number | undefined;
      if (typeof rawLimit === "string") {
        if (!/^\d+$/.test(rawLimit)) {
          writeError(
            stdout,
            asJson,
            `invalid --limit value "${rawLimit}": expected a positive integer`,
            {
              code: "INVALID_ARGUMENT",
              help: `Specify a positive integer for --limit, e.g. \`biblehub occurrences ${parsed.positionals[0]!} --limit 25\`.`,
            },
          );
          return 2;
        }
        limit = Number.parseInt(rawLimit, 10);
      }

      const rawOffset = parsed.flags["offset"];
      let offset: number | undefined;
      if (typeof rawOffset === "string") {
        if (!/^\d+$/.test(rawOffset)) {
          writeError(
            stdout,
            asJson,
            `invalid --offset value "${rawOffset}": expected a non-negative integer`,
            {
              code: "INVALID_ARGUMENT",
              help: `Specify a non-negative integer for --offset, e.g. \`biblehub occurrences ${parsed.positionals[0]!} --offset 0\`.`,
            },
          );
          return 2;
        }
        offset = Number.parseInt(rawOffset, 10);
      }

      const bookFlag = parsed.flags["book"];
      const concordance = await listOccurrences(parsed.positionals[0]!, {
        ...extractCoreOptions(deps, {
          env,
          refresh: Boolean(parsed.flags["refresh"]),
        }),
        ...(limit !== undefined ? { limit } : {}),
        ...(offset !== undefined ? { offset } : {}),
        ...(typeof bookFlag === "string" ? { book: bookFlag } : {}),
      });
      writeStructured(stdout, formatCliConcordanceHelp(concordance), asJson);
      return 0;
    }

    if (spec.name === "translations") {
      if (parsed.positionals.length > 0) {
        writeError(
          stdout,
          asJson,
          `unexpected arguments for \`translations\`: ${parsed.positionals.join(" ")}`,
          {
            help: `Usage: ${spec.usage}`,
          },
        );
        return 2;
      }

      const translations = listTranslations();
      writeStructured(
        stdout,
        {
          default_translation: resolveDefaultTranslationLabel(env),
          count: translations.length,
          translations: translations.map((t) => ({
            slug: t.slug,
            name: t.name,
            coverage: t.coverage,
            aliases: [...t.aliases],
          })),
          help: [
            'Run `biblehub read "<passage>" --translation <slug>` to read in a specific translation',
            "Note: `--translation nasb` / `nasb2020` selects NASB 2020 (`nasb_`); use `--translation nasb95` for NASB 1995 (`nasb`)",
          ],
        },
        asJson,
      );
      return 0;
    }

    if (spec.name === "mcp") {
      if (parsed.positionals.length > 0) {
        writeError(
          stdout,
          asJson,
          `unexpected arguments for \`mcp\`: ${parsed.positionals.join(" ")}`,
          {
            help: `Usage: ${spec.usage}`,
          },
        );
        return 2;
      }

      const { startMcpServer } = await import("../mcp/index.js");
      await startMcpServer({
        ...extractCoreOptions(deps, { env }),
        stderr,
      });
      return 0;
    }

    writeError(stdout, asJson, `unknown command \`${spec.name}\``);
    return 2;
  } catch (err) {
    return handleCliError(err, stdout, stderr, asJson);
  }
}

export async function main(
  argv: readonly string[] = process.argv.slice(2),
): Promise<number> {
  return runCli(argv);
}
