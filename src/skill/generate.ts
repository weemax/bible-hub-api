import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  CLI_DESCRIPTION,
  CLI_NAME,
  COMMANDS,
  DEFAULT_TRANSLATION,
  ENV_VARS,
  EXIT_CODES,
  HOME_NEXT_STEPS,
  PORTABLE_CLI_COMMAND,
  SKILL_DESCRIPTION,
  TOP_LEVEL_FLAGS,
  type CommandFlagSpec,
  type CommandSpec,
} from "../cli/guidance.js";

export interface SkillGeneratorOptions {
  outputPath?: string;
  stdout?: (chunk: string) => void;
  stderr?: (chunk: string) => void;
}

function toPortableCommand(command: string): string {
  if (command === CLI_NAME) {
    return PORTABLE_CLI_COMMAND;
  }
  if (command.startsWith(`${CLI_NAME} `)) {
    return `${PORTABLE_CLI_COMMAND}${command.slice(CLI_NAME.length)}`;
  }
  return command;
}

function toPortableInline(text: string): string {
  return text.replace(
    new RegExp(`\`${CLI_NAME}(\\s[^\`]*)?\``, "g"),
    (_match, rest: string | undefined) =>
      `\`${PORTABLE_CLI_COMMAND}${rest ?? ""}\``,
  );
}

function formatFlagLine(flag: CommandFlagSpec): string {
  const signature = flag.valuePlaceholder
    ? `${flag.name} ${flag.valuePlaceholder}`
    : flag.name;
  const meta: string[] = [];
  if (flag.aliases && flag.aliases.length > 0) {
    meta.push(`aliases: ${flag.aliases.map((a) => `\`${a}\``).join(", ")}`);
  }
  if (flag.defaultValue !== undefined) {
    meta.push(`default: \`${flag.defaultValue}\``);
  }
  const suffix = meta.length > 0 ? ` (${meta.join("; ")})` : "";
  return `- \`${signature}\`${suffix}: ${flag.description}`;
}

function renderCommandBlock(
  spec: CommandSpec,
  headingLevel: "###" | "####",
  parentName?: string,
): string[] {
  const headingLabel = parentName ? `${parentName} ${spec.name}` : spec.name;
  const lines: string[] = [
    `${headingLevel} \`${headingLabel}\``,
    "",
    spec.summary,
    "",
    `Usage: \`${toPortableCommand(spec.usage)}\``,
  ];

  if (spec.arguments.length > 0) {
    lines.push("", "Arguments:");
    for (const arg of spec.arguments) {
      const req = arg.required ? "required" : "optional";
      lines.push(`- \`<${arg.name}>\` (${req}): ${arg.description}`);
    }
  }

  lines.push("", "Flags:");
  for (const flag of spec.flags) {
    lines.push(formatFlagLine(flag));
  }
  lines.push("- `--help`: Show concise help for this command");

  if (spec.examples.length > 0) {
    lines.push("", "Examples:", "```sh");
    for (const example of spec.examples) {
      lines.push(toPortableCommand(example));
    }
    lines.push("```");
  }

  if (spec.subcommands && spec.subcommands.length > 0) {
    for (const sub of spec.subcommands) {
      lines.push("", ...renderCommandBlock(sub, "####", spec.name));
    }
  }

  return lines;
}

function escapeYamlDoubleQuoted(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function renderSkillMarkdown(): string {
  const lines: string[] = [
    "---",
    `name: ${CLI_NAME}`,
    `description: "${escapeYamlDoubleQuoted(SKILL_DESCRIPTION)}"`,
    "---",
    "",
    "<!-- Generated from src/cli/guidance.ts. Do not edit manually; run `npm run skill:generate`. -->",
    "",
    `# ${CLI_NAME}`,
    "",
    CLI_DESCRIPTION,
    "",
    "## Running Commands",
    "",
    `Run commands non-interactively with \`${PORTABLE_CLI_COMMAND} <command> ...\` (no global install required; if \`${CLI_NAME}\` is already installed on \`PATH\`, you may run \`${CLI_NAME}\` directly).`,
    "",
    `- **Output format**: TOON on \`stdout\` by default (token-efficient); pass \`--json\` for structured JSON.`,
    `- **Default Translation**: \`${DEFAULT_TRANSLATION}\` (override with \`--translation <slug>\` or \`BIBLEHUB_TRANSLATION\`).`,
    `- **Errors & channels**: Structured errors and actionable \`help\` hints are written to \`stdout\`; diagnostics go to \`stderr\`. Unknown commands and flags fail loudly with exit code \`2\`.`,
    `- **Offline cache**: Fetched BibleHub HTML is cached permanently on disk and served locally on repeat lookups. Pass \`--refresh\` on any lookup command to force a fresh upstream fetch.`,
    "",
    "## Quick Start",
    "",
    ...HOME_NEXT_STEPS.map((step) => `- ${toPortableInline(step)}`),
    "",
    "## Commands",
  ];

  for (const cmd of COMMANDS) {
    lines.push("", ...renderCommandBlock(cmd, "###"));
  }

  lines.push("", "## Global Flags", "");
  for (const flag of TOP_LEVEL_FLAGS) {
    lines.push(formatFlagLine(flag));
  }
  lines.push("- `--help` (aliases: `-h`): Show concise command overview");

  lines.push("", "## Environment Variables", "");
  for (const envVar of ENV_VARS) {
    lines.push(
      `- \`${envVar.name}\` (default: ${envVar.defaultValue}): ${envVar.description}`,
    );
  }

  lines.push("", "## Exit Codes", "");
  for (const exitCode of EXIT_CODES) {
    lines.push(`- \`${exitCode.code}\`: ${exitCode.meaning}`);
  }

  return `${lines.join("\n")}\n`;
}

const GENERATOR_USAGE =
  "Usage: node scripts/generate-skill.mjs [--check] [--output <path>] [--help]\n";

export async function runSkillGenerator(
  argv: readonly string[],
  options: SkillGeneratorOptions = {},
): Promise<number> {
  const stdout =
    options.stdout ?? ((chunk: string) => process.stdout.write(chunk));
  const stderr =
    options.stderr ?? ((chunk: string) => process.stderr.write(chunk));

  let check = false;
  let outputPath = options.outputPath ?? resolve(process.cwd(), "SKILL.md");

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]!;
    if (token === "--check") {
      check = true;
      continue;
    }
    if (token === "--help" || token === "-h") {
      stdout(GENERATOR_USAGE);
      return 0;
    }
    if (token === "--output" || token === "-o") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) {
        stderr(`Missing value for ${token}.\n${GENERATOR_USAGE}`);
        return 2;
      }
      outputPath = resolve(next);
      i += 1;
      continue;
    }
    if (token.startsWith("--output=")) {
      const value = token.slice("--output=".length);
      if (!value) {
        stderr(`Missing value for --output.\n${GENERATOR_USAGE}`);
        return 2;
      }
      outputPath = resolve(value);
      continue;
    }
    if (token.startsWith("-")) {
      stderr(`Unknown flag ${token}.\n${GENERATOR_USAGE}`);
      return 2;
    }
    stderr(`Unexpected argument "${token}".\n${GENERATOR_USAGE}`);
    return 2;
  }

  const expected = renderSkillMarkdown();

  if (check) {
    let actual: string;
    try {
      actual = await readFile(outputPath, "utf8");
    } catch (err) {
      if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
        stderr(
          `SKILL.md is missing at ${outputPath}. Run \`npm run skill:generate\` to generate it.\n`,
        );
        return 1;
      }
      throw err;
    }

    if (actual !== expected) {
      stderr(
        `SKILL.md at ${outputPath} is out of date with src/cli/guidance.ts. Run \`npm run skill:generate\` to update it.\n`,
      );
      return 1;
    }

    stdout(`SKILL.md is up to date (${outputPath}).\n`);
    return 0;
  }

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, expected, "utf8");
  stdout(`Generated ${outputPath}.\n`);
  return 0;
}
