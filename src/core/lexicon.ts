import { BibleHubError } from "./errors.js";
import { createPageFetcher } from "./http.js";
import { parseLexiconHtml } from "./parsers/lexicon.js";
import { parseStrongsNumber } from "./strongs.js";
import type { DefineStrongsOptions, LexiconEntry } from "./types.js";

export async function defineStrongs(
  strongsInput: string,
  options: DefineStrongsOptions = {},
): Promise<LexiconEntry> {
  const strongs = parseStrongsNumber(strongsInput);
  const fetcher = createPageFetcher(options);

  const result = await fetcher.fetchHtml(strongs.urlPath, {
    refresh: options.refresh,
  });

  if (result.status === 404 || result.html === null) {
    throw new BibleHubError(
      "STRONGS_NOT_FOUND",
      `Strong's Number ${strongs.canonical} was not found on BibleHub`,
      {
        help: `Verify the Strong's Number (Greek G1–G5624, Hebrew/Aramaic H1–H8674) and retry, e.g. \`biblehub define G3056\` or \`biblehub define H7225\`.`,
        details: { strongs: strongs.canonical, path: strongs.urlPath },
      },
    );
  }

  return parseLexiconHtml(result.html, strongs);
}
