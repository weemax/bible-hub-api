# Permanent raw-HTML disk cache with manual purge

BibleHub's pages are cached locally on disk as gzipped raw HTML under `$XDG_CACHE_HOME/biblehub` (default `~/.cache/biblehub`, overridable via `BIBLEHUB_CACHE_DIR`), keyed by BibleHub path (for example, `html/bsb/john/1.htm.gz`). Cached entries never expire automatically; when a page exists in cache, it is served locally without contacting BibleHub, and updates happen only via explicit manual purge (`biblehub cache clear [--path <prefix>]`) or per-command `--refresh`.

## Considered Options

- **Expiring HTTP TTL cache (e.g. 30 days)**: Unnecessary network traffic because Scripture text, Strong's Concordance, Thayer's, and Brown-Driver-Briggs are effectively immutable.
- **Caching parsed JSON instead of raw HTML**: Faster repeat reads, but forces re-fetching from BibleHub whenever we fix a parser bug or extract an additional field from already-visited pages.

## Consequences

- Repeat lookups of chapters, verses, lexicons, and concordances work offline with zero network latency and minimal load on BibleHub.
- Parser improvements immediately take effect on previously cached pages without re-downloading.
- Upstream corrections or layout changes on BibleHub are only picked up after a manual `cache clear` or `--refresh`.
