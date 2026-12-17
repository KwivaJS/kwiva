// Document response assembly (buffered and streaming), split out of route.ts
// so the route pipeline stays inside the file-size budget.

import type { ReactElement } from "react";

import { documentEpilogue, documentPrologueWithSeed } from "./document";
import { renderTreeToString, streamPage } from "./stream";
import type { HydrationSeed } from "./types";

/** The render options a document response reads. */
export interface DocumentResponseOptions {
  readonly stream?: boolean;
  readonly extraScripts?: ReadonlyArray<string>;
  readonly onError?: (error: unknown) => void;
  /** Request signal, threaded into the streaming renderer. */
  readonly signal?: AbortSignal;
  /** `<html lang>` value. */
  readonly lang?: string;
  /** Extra `<body>` attributes (trusted). */
  readonly bodyAttributes?: string;
}

/** Shell attributes shared by the buffered and streaming paths. */
function shellOf(options: DocumentResponseOptions): {
  lang?: string;
  bodyAttributes?: string;
} {
  return {
    ...(options.lang !== undefined ? { lang: options.lang } : {}),
    ...(options.bodyAttributes !== undefined
      ? { bodyAttributes: options.bodyAttributes }
      : {}),
  };
}

/** Assemble the HTML document (streamed or buffered) for a rendered tree. */
export async function documentResponse(
  options: DocumentResponseOptions,
  headHtml: string,
  tree: ReactElement | null,
  seed: HydrationSeed,
  clientScript: string,
  status: number = 200,
  nonce?: string
): Promise<Response> {
  if (options.stream === true) {
    return streamPage({
      head: headHtml,
      tree,
      seed,
      clientScript,
      earlySeed: true,
      status,
      ...(nonce !== undefined ? { nonce } : {}),
      ...(options.extraScripts !== undefined
        ? { extraScripts: options.extraScripts }
        : {}),
      ...(options.onError !== undefined ? { onError: options.onError } : {}),
      ...(options.signal !== undefined ? { signal: options.signal } : {}),
      ...shellOf(options),
    });
  }
  // Buffered documents still drain the React stream so Suspense boundaries
  // resolve fully before the string response is sent.
  const body = await renderTreeToString(tree, {
    ...(nonce !== undefined ? { nonce } : {}),
    ...(options.onError !== undefined ? { onError: options.onError } : {}),
  });
  const document = `${documentPrologueWithSeed(headHtml, seed, nonce, shellOf(options))}${body}${documentEpilogue(
    {
      seed,
      clientScript,
      ...(nonce !== undefined ? { nonce } : {}),
      ...(options.extraScripts !== undefined
        ? { extraScripts: options.extraScripts }
        : {}),
      omitSeed: true,
    }
  )}`;
  return new Response(document, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
