// Document shell helpers (shared by the string and streaming renderers).

import { escapeHtml } from "@kwiva/core/html";

export { escapeHtml };

import type { HydrationSeed } from "./types";

/** Serialize the hydration seed (XSS-safe: `<` escaped). */
export function serializeSeed(seed: HydrationSeed): string {
  return JSON.stringify(seed).replace(/</g, "\\u003c");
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

/** Document suffix (seed + client scripts, closing tags). */
export function documentEpilogue(options: {
  seed: HydrationSeed;
  clientScript: string;
  extraScripts?: ReadonlyArray<string>;
}): string {
  const extras = (options.extraScripts ?? [])
    .map((src) => `<script src="${escapeHtml(src)}" defer></script>`)
    .join("\n    ");
  return `</div>
    <script>window.__KWIVA__ = ${serializeSeed(options.seed)};</script>
    <script src="${escapeHtml(options.clientScript)}" defer></script>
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
