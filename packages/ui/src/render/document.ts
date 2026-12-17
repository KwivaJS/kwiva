// Document shell helpers (shared by the string and streaming renderers).

import { escapeHtml } from "@kwivajs/core/html";
import { stringify } from "devalue";

export { escapeHtml };

import type { HydrationSeed } from "./types";

/** Marker for the `devalue`-encoded seed payload. */
export const SEED_MARKER = "__devalue";

/** `nonce="…"` attribute for script tags under a nonce-based CSP. */
function scriptNonce(nonce?: string): string {
  return nonce === undefined ? "" : ` nonce="${escapeHtml(nonce)}"`;
}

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

/** Everything up to (but not including) the hydration root element. */
export interface DocumentShellOptions {
  /** `<html lang>` value; omitted when absent. */
  readonly lang?: string;
  /** Extra `<body>` attributes (trusted HTML, caller-owned). */
  readonly bodyAttributes?: string;
}

function htmlOpen(options?: DocumentShellOptions): string {
  const lang =
    options?.lang === undefined ? "" : ` lang="${escapeHtml(options.lang)}"`;
  return `<html${lang}>`;
}

function bodyOpen(options?: DocumentShellOptions): string {
  const attributes =
    options?.bodyAttributes === undefined ? "" : ` ${options.bodyAttributes}`;
  return `<body${attributes}>`;
}

function documentStart(head: string, options?: DocumentShellOptions): string {
  return `<!DOCTYPE html>
${htmlOpen(options)}
  <head>
    ${head}
  </head>
  ${bodyOpen(options)}
    `;
}

/** Document prefix (everything before the body HTML). */
export function documentPrologue(
  head: string,
  options?: DocumentShellOptions
): string {
  return `${documentStart(head, options)}<div id="root">`;
}

/**
 * Document prefix with the hydration seed emitted BEFORE the tree. Streaming
 * clients can start hydration as soon as this chunk arrives. The seed script
 * must stay OUTSIDE `#root`: React hydrates that container and would otherwise
 * meet a <script> where it expects the first app element.
 */
export function documentPrologueWithSeed(
  head: string,
  seed: HydrationSeed,
  nonce?: string,
  options?: DocumentShellOptions
): string {
  return `${documentStart(head, options)}<script${scriptNonce(nonce)}>window.__KWIVA__ = ${serializeSeed(seed)};</script>
    <div id="root">`;
}

/** Document suffix (seed + client scripts, closing tags). */
export function documentEpilogue(options: {
  seed: HydrationSeed;
  clientScript: string;
  extraScripts?: ReadonlyArray<string>;
  /** When the seed was already emitted in the prologue. */
  omitSeed?: boolean;
  /** CSP nonce for every emitted script tag. */
  nonce?: string;
}): string {
  const nonce = scriptNonce(options.nonce);
  const extras = (options.extraScripts ?? [])
    .map((src) => `<script${nonce} src="${escapeHtml(src)}" defer></script>`)
    .join("\n    ");
  const seedScript =
    options.omitSeed === true
      ? ""
      : `<script${nonce}>window.__KWIVA__ = ${serializeSeed(options.seed)};</script>\n    `;
  return `</div>
    ${seedScript}<script${nonce} type="module" src="${escapeHtml(options.clientScript)}" defer></script>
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
  nonce?: string;
  lang?: string;
  bodyAttributes?: string;
}): string {
  const shell = {
    ...(options.lang !== undefined ? { lang: options.lang } : {}),
    ...(options.bodyAttributes !== undefined
      ? { bodyAttributes: options.bodyAttributes }
      : {}),
  };
  return `${documentPrologue(options.head, shell)}${options.body}${documentEpilogue(
    {
      seed: options.seed,
      clientScript: options.clientScript,
      ...(options.extraScripts !== undefined
        ? { extraScripts: options.extraScripts }
        : {}),
      ...(options.nonce !== undefined ? { nonce: options.nonce } : {}),
    }
  )}`;
}
