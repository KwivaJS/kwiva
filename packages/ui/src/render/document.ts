// Document shell helpers (shared by the string and streaming renderers).

import { escapeHtml } from "@kwiva/core/html";
import { stringify } from "devalue";

export { escapeHtml };

import type { HydrationSeed } from "./types";

/** Marker for the `devalue`-encoded seed payload. */
export const SEED_MARKER = "__devalue";

/**
 * Serialize the hydration seed with `devalue` (same serializer as islands), so
 * Dates, BigInts, undefined and Maps survive SSR → hydration unchanged. The
 * outer JSON wrapper keeps the existing inline-script format and gives the
 * client a way to recognize legacy JSON seeds.
 */
export function serializeSeed(seed: HydrationSeed): string {
  const payload = JSON.stringify({ [SEED_MARKER]: stringify(seed) });
  return payload
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/** Document prefix (everything before the body HTML). */
export function documentPrologue(head: string): string {
  return `<!DOCTYPE html>
<html>
  <head>
    ${head}
  </head>
  <body>
    <div id="root">`;
}

/**
 * Document prefix with the hydration seed emitted BEFORE the tree. Streaming
 * clients can start hydration as soon as this chunk arrives.
 */
export function documentPrologueWithSeed(
  head: string,
  seed: HydrationSeed
): string {
  return `${documentPrologue(head)}<script>window.__KWIVA__ = ${serializeSeed(seed)};</script>\n    `;
}

/** Document suffix (seed + client scripts, closing tags). */
export function documentEpilogue(options: {
  seed: HydrationSeed;
  clientScript: string;
  extraScripts?: ReadonlyArray<string>;
  /** When the seed was already emitted in the prologue. */
  omitSeed?: boolean;
}): string {
  const extras = (options.extraScripts ?? [])
    .map((src) => `<script src="${escapeHtml(src)}" defer></script>`)
    .join("\n    ");
  const seedScript =
    options.omitSeed === true
      ? ""
      : `<script>window.__KWIVA__ = ${serializeSeed(options.seed)};</script>\n    `;
  return `</div>
    ${seedScript}<script type="module" src="${escapeHtml(options.clientScript)}" defer></script>
    ${extras}
  </body>
</html>`;
}

/** Wrap body HTML in the document shell. */
export function renderDocument(options: {
  head: string;
  body: string;
  seed: HydrationSeed;
  clientScript: string;
  extraScripts?: ReadonlyArray<string>;
}): string {
  return `${documentPrologue(options.head)}${options.body}${documentEpilogue({
    seed: options.seed,
    clientScript: options.clientScript,
    ...(options.extraScripts !== undefined
      ? { extraScripts: options.extraScripts }
      : {}),
  })}`;
}
