---
name: biblehub
description: "Read Scripture Passages in 46 Translations, run Greek/Hebrew/Aramaic Verse Analysis with Interlinear Tokens, look up Strong's Number Lexicon Entries, and list Concordance Entry occurrences via the biblehub CLI. Use when studying Bible verses, comparing Translations, or analyzing original Greek, Hebrew, or Aramaic words."
---

<!-- Generated from src/cli/guidance.ts. Do not edit manually; run `npm run skill:generate`. -->

# biblehub

Fetch and study Scripture passages, original-language analysis, lexicons, and concordances from BibleHub.

## Running Commands

Run commands non-interactively with `npx -y bible-hub-api <command> ...` (no global install required; if `biblehub` is already installed on `PATH`, you may run `biblehub` directly).

- **Output format**: TOON on `stdout` by default (token-efficient); pass `--json` for structured JSON.
- **Default Translation**: `BSB` (override with `--translation <slug>` or `BIBLEHUB_TRANSLATION`).
- **Errors & channels**: Structured errors and actionable `help` hints are written to `stdout`; diagnostics go to `stderr`. Unknown commands and flags fail loudly with exit code `2`.
- **Offline cache**: Fetched BibleHub HTML is cached permanently on disk and served locally on repeat lookups. Pass `--refresh` on any lookup command to force a fresh upstream fetch.

## Quick Start

- Run `npx -y bible-hub-api read "John 1:1-5"` to read a passage in BSB
- Run `npx -y bible-hub-api read "John 1:1" --parallel` to compare translations side by side
- Run `npx -y bible-hub-api analyze "John 1:1"` to inspect Greek/Hebrew interlinear tokens
- Run `npx -y bible-hub-api define G3056` to inspect a Greek or Hebrew Lexicon Entry
- Run `npx -y bible-hub-api occurrences G3056` to list biblical occurrences of a Strong's Number
- Run `npx -y bible-hub-api translations` to list supported translations and aliases
- Run `npx -y bible-hub-api cache status` to inspect the local HTML cache
- Run `npx -y bible-hub-api mcp` to start the stdio MCP server
- Run `npx -y bible-hub-api read --help` for options and examples

## Commands

### `read`

Read a chapter, verse, or single-chapter verse range

Usage: `npx -y bible-hub-api read "<passage>" [--translation <slug>] [--parallel] [--refresh] [--json]`

Arguments:
- `<passage>` (required): Scripture Passage within a single chapter (e.g. "John 1", "John 1:1", "John 1:1-5", "Jude 4")

Flags:
- `--translation <slug>` (aliases: `-t`; default: `BIBLEHUB_TRANSLATION or bsb`): Translation slug or alias (e.g. bsb, niv, esv, nasb, nasb95, kjv)
- `--parallel`: Compare a single verse across all available translations side by side
- `--refresh`: Bypass the local cache, fetch fresh HTML from BibleHub, and update the cache
- `--json`: Output structured JSON instead of TOON
- `--help`: Show concise help for this command

Examples:
```sh
npx -y bible-hub-api read "John 1"
npx -y bible-hub-api read "John 1:1-5" --translation esv
npx -y bible-hub-api read "John 1:1" --parallel
npx -y bible-hub-api read "Jude 4" --json
```

### `analyze`

Analyze a verse or passage into ordered original-language interlinear tokens

Usage: `npx -y bible-hub-api analyze "<passage>" [--include text,lexicon] [--word "<term>"] [--define] [--full] [--refresh] [--json]`

Arguments:
- `<passage>` (required): Scripture Passage within a single chapter (e.g. "John 1:1", "Genesis 1:1", "Daniel 2:4", "Jude 1", "John 1:1-3")

Flags:
- `--include <views>`: Attach supplementary Verse Analysis views: text (critical manuscript texts), lexicon (Translation-aligned lexicon tables); comma-separated or repeated flags allowed
- `--word "<term>"`: Filter interlinear tokens by English gloss, transliteration, or Greek/Hebrew script (case- and diacritic-insensitive)
- `--define`: Fetch and attach deduplicated Lexicon Entries for tokens matched by --word (requires --word; respects default lexicon truncation)
- `--full`: Disable the default 10-verse cap when analyzing longer ranges or full chapters
- `--refresh`: Bypass the local cache, fetch fresh HTML from BibleHub, and update the cache
- `--json`: Output structured JSON instead of TOON
- `--help`: Show concise help for this command

Examples:
```sh
npx -y bible-hub-api analyze "John 1:1"
npx -y bible-hub-api analyze "John 1:1" --include text,lexicon
npx -y bible-hub-api analyze "Genesis 1:1" --include text
npx -y bible-hub-api analyze "John 1:1" --word "Word" --define
npx -y bible-hub-api analyze "Genesis 1:1" --word "bereshit" --define
npx -y bible-hub-api analyze "John 1:1-3" --json
npx -y bible-hub-api analyze "John 1" --full
```

### `define`

Look up a Lexicon Entry by Greek or Hebrew Strong's Number

Usage: `npx -y bible-hub-api define <strongs> [--section summary|strongs|helps|nas|lexicon|topical|all] [--full] [--refresh] [--json]`

Arguments:
- `<strongs>` (required): Strong's Number prefixed with G (Greek) or H (Hebrew/Aramaic), e.g. G3056, H7225, H1254a

Flags:
- `--section <section>`: Return only the specified section(s) untruncated (summary, strongs, helps, nas, lexicon, topical, all; comma-separated or repeated flags allowed)
- `--full`: Return the complete untruncated Lexicon Entry without truncation hints
- `--refresh`: Bypass the local cache, fetch fresh HTML from BibleHub, and update the cache
- `--json`: Output structured JSON instead of TOON
- `--help`: Show concise help for this command

Examples:
```sh
npx -y bible-hub-api define G3056
npx -y bible-hub-api define G3056 --section lexicon
npx -y bible-hub-api define H1254a
npx -y bible-hub-api define H7225 --full --json
```

### `occurrences`

List biblical occurrences of a Strong's Number with pagination and book filtering

Usage: `npx -y bible-hub-api occurrences <strongs> [--limit 25] [--offset 0] [--book <book>] [--refresh] [--json]`

Arguments:
- `<strongs>` (required): Greek or Hebrew Strong's Number (e.g. G3056, H7225)

Flags:
- `--limit <n>` (default: `25`): Maximum number of occurrences to return (positive integer)
- `--offset <n>` (default: `0`): Number of occurrences to skip (non-negative integer)
- `--book <book>`: Filter occurrences to a single canonical book (e.g. john, "1 cor", genesis)
- `--refresh`: Bypass the local cache, fetch fresh HTML from BibleHub, and update the cache
- `--json`: Output structured JSON instead of TOON
- `--help`: Show concise help for this command

Examples:
```sh
npx -y bible-hub-api occurrences G3056
npx -y bible-hub-api occurrences G3056 --book john --limit 10
npx -y bible-hub-api occurrences H7225 --offset 25 --limit 25
```

### `translations`

List all supported BibleHub translations, testament coverage, and aliases

Usage: `npx -y bible-hub-api translations [--json]`

Flags:
- `--json`: Output structured JSON instead of TOON
- `--help`: Show concise help for this command

Examples:
```sh
npx -y bible-hub-api translations
npx -y bible-hub-api translations --json
```

### `cache`

Inspect or purge the permanent local HTML cache

Usage: `npx -y bible-hub-api cache <status|clear> [flags]`

Flags:
- `--json`: Output structured JSON instead of TOON
- `--help`: Show concise help for this command

Examples:
```sh
npx -y bible-hub-api cache status
npx -y bible-hub-api cache clear
npx -y bible-hub-api cache clear --path bsb/john
```

#### `cache status`

Report cache directory path, cached page count, and total disk size

Usage: `npx -y bible-hub-api cache status [--json]`

Flags:
- `--json`: Output structured JSON instead of TOON
- `--help`: Show concise help for this command

Examples:
```sh
npx -y bible-hub-api cache status
npx -y bible-hub-api cache status --json
```

#### `cache clear`

Remove all cached HTML pages or only entries matching a path prefix

Usage: `npx -y bible-hub-api cache clear [--path <prefix>] [--json]`

Flags:
- `--path <prefix>`: Delete only cached entries matching a relative path prefix (e.g. "bsb/john" or "greek/3056")
- `--json`: Output structured JSON instead of TOON
- `--help`: Show concise help for this command

Examples:
```sh
npx -y bible-hub-api cache clear
npx -y bible-hub-api cache clear --path bsb/john
npx -y bible-hub-api cache clear --path greek/3056 --json
```

### `mcp`

Start the stdio MCP server exposing read_passage, analyze_verse, define_strongs, and list_occurrences

Usage: `npx -y bible-hub-api mcp`

Flags:
- `--help`: Show concise help for this command

Examples:
```sh
npx -y bible-hub-api mcp
npx -y bible-hub-api mcp --help
```

## Global Flags

- `--json`: Output structured JSON instead of TOON
- `--version` (aliases: `-v`, `-V`): Print the bare CLI version and exit
- `--help` (aliases: `-h`): Show concise command overview

## Environment Variables

- `BIBLEHUB_TRANSLATION` (default: BSB): Default Translation slug or alias when --translation is omitted
- `BIBLEHUB_CACHE_DIR` (default: XDG user cache directory): Directory for the permanent gzipped raw-HTML cache (overrides XDG_CACHE_HOME)

## Exit Codes

- `0`: Success (including idempotent no-ops and definitive empty states)
- `1`: Runtime error (Passage or Strong's Number not found, unsupported Translation, parse failure, or upstream HTTP error)
- `2`: Usage or validation error (unknown command or flag, missing argument, cross-chapter range, or invalid Passage or Strong's Number)
