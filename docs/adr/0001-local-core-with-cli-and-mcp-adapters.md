# Local-first TypeScript core with AXI CLI and MCP adapters over BibleHub static HTML

This repository is named `bible-hub-api`, which might suggest a hosted HTTP REST server or a browser-automated scraper. Instead, we are building a local-first TypeScript (Node 20+ / Bun compatible) core library exposed through two thin adapters—an AXI-style CLI (`biblehub`) and a stdio MCP server (`biblehub mcp`)—that fetches BibleHub's server-rendered static HTML directly over plain HTTP and models 4 semantic capabilities (**Passage** reading, **Verse Analysis**, **Lexicon Entry**, and **Concordance Entry**) rather than mirroring BibleHub's overlapping URL structure 1-to-1.

## Considered Options

- **Hosted HTTP REST API**: Adds deployment, auth, hosting cost, and copyright/terms exposure for third-party copyrighted translations, while primary usage is personal study with local AI agents. An HTTP adapter can still be added later over the core library if needed.
- **Headless browser scraping (Playwright / Blood Browser at runtime)**: Unnecessary latency and dependency weight because BibleHub serves pure static HTML over Apache; only ad and menu iframes rely on client-side JS.
- **1:1 URL-mirrored endpoints (`/interlinear`, `/text`, `/strongs`, `/lexicon`)**: Exposes BibleHub's redundant page layouts to agents and buries the actual scholarly lexicons under `/greek/<num>.htm` and `/hebrew/<num>.htm`.

## Consequences

- The core library remains runtime-agnostic (no Bun-only APIs) and UI/transport-agnostic, so CLI, MCP, and future adapters share one parser, reference normalizer, and cache.
- Because the core parses BibleHub's static HTML directly, HTML markup changes on BibleHub require updating the parser; fixture-based tests and strict parse-failure detection are required to catch drift early.
