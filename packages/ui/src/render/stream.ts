// Streaming SSR — the shell is sent immediately, the React tree streams
// (Suspense boundaries flush progressively). R2b Wave 3.
//
// Suspense is what keeps a streamed document alive: React's server renderer
// reports a render error at the nearest Suspense boundary and retries that
// segment in the browser, where ErrorBoundary takes over. React reports
// render errors through `onError`; this module guarantees the document still
// closes (with its seed and client script) when one escapes.

import type { ReactElement } from "react";

import {
  renderToReadableStream,
  type RenderToReadableStreamOptions,
} from "react-dom/server";

import {
  documentEpilogue,
  documentPrologue,
  documentPrologueWithSeed,
  escapeHtml,
} from "./document";
import type { HydrationSeed } from "./types";

export interface StreamPageOptions {
  readonly head: string;
  readonly tree: ReactElement | null;
  readonly seed: HydrationSeed;
  readonly clientScript: string;
  readonly extraScripts?: ReadonlyArray<string>;
  readonly onError?: (error: unknown) => void;
  /** Emit the seed in the prologue so hydration can start before data flushes. */
  readonly earlySeed?: boolean;
  /** CSP nonce for emitted script tags (document and React's inline scripts). */
  readonly nonce?: string;
  readonly status?: number;
  /** Request signal: cancels React's stream when the client disconnects. */
  readonly signal?: AbortSignal;
  /** `<html lang>` value. */
  readonly lang?: string;
  /** Extra `<body>` attributes (trusted). */
  readonly bodyAttributes?: string;
}

/** Options shared by the streaming and buffered render entries. */
export interface RenderTreeOptions {
  readonly onError?: (error: unknown) => void;
  readonly nonce?: string;
}

/** React render options, omitting absent keys instead of passing undefined. */
function reactOptions(
  options: RenderTreeOptions
): RenderToReadableStreamOptions {
  return {
    ...(options.onError !== undefined ? { onError: options.onError } : {}),
    ...(options.nonce !== undefined ? { nonce: options.nonce } : {}),
  };
}

function prologueFor(options: StreamPageOptions): string {
  const shell = {
    ...(options.lang !== undefined ? { lang: options.lang } : {}),
    ...(options.bodyAttributes !== undefined
      ? { bodyAttributes: options.bodyAttributes }
      : {}),
  };
  return options.earlySeed === true
    ? documentPrologueWithSeed(options.head, options.seed, options.nonce, shell)
    : documentPrologue(options.head, shell);
}

function epilogueFor(options: StreamPageOptions): string {
  return documentEpilogue({
    seed: options.seed,
    clientScript: options.clientScript,
    ...(options.extraScripts !== undefined
      ? { extraScripts: options.extraScripts }
      : {}),
    ...(options.nonce !== undefined ? { nonce: options.nonce } : {}),
    omitSeed: options.earlySeed === true,
  });
}

/** Alert markup rendered inside `#root` when the server shell fails. */
function errorMarkup(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return `<div role="alert"><h1>Something went wrong</h1>${
    message === "" ? "" : `<p>${escapeHtml(message)}</p>`
  }</div>`;
}

/**
 * Render a tree to a complete HTML string, waiting for every Suspense
 * boundary to resolve. Used by the buffered document path.
 */
export async function renderTreeToString(
  tree: ReactElement | null,
  options: RenderTreeOptions = {}
): Promise<string> {
  const stream = await renderToReadableStream(tree, reactOptions(options));
  return await new Response(stream).text();
}

/**
 * Render the document as a stream. The returned response has no
 * `content-length`; HTTP servers chunk it.
 *
 * Pull-driven: React is read only when the consumer wants another chunk, so a
 * slow client applies backpressure instead of buffering the whole document.
 * A request abort cancels React's reader.
 */
export async function streamPage(
  options: StreamPageOptions
): Promise<Response> {
  const encoder = new TextEncoder();
  const prologue = prologueFor(options);
  const epilogue = epilogueFor(options);
  let body: ReadableStream<Uint8Array>;
  try {
    body = await renderToReadableStream(options.tree, reactOptions(options));
  } catch (error) {
    // The shell itself failed: still send a complete document (seed + client
    // script) so the browser can recover through the page ErrorBoundary.
    return new Response(`${prologue}${errorMarkup(error)}${epilogue}`, {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
  const signal = options.signal;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let phase: "prologue" | "body" | "epilogue" | "done" = "prologue";
  const cancelBody = (reason?: unknown): void => {
    const active = reader;
    reader = undefined;
    if (active !== undefined) void active.cancel(reason);
  };
  const onAbort = (): void => {
    cancelBody(signal?.reason);
  };
  if (signal !== undefined) {
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (signal?.aborted === true) {
        phase = "done";
        controller.error(signal.reason);
        return;
      }
      if (phase === "prologue") {
        phase = "body";
        controller.enqueue(encoder.encode(prologue));
        return;
      }
      if (phase === "body") {
        try {
          reader ??= body.getReader();
          const { done, value } = await reader.read();
          if (!done && value !== undefined) {
            controller.enqueue(value);
            return;
          }
        } catch {
          // React already reported the render error through `onError`; finish
          // the document instead of aborting it mid-stream.
        }
        phase = "epilogue";
      }
      if (phase === "epilogue") {
        phase = "done";
        signal?.removeEventListener("abort", onAbort);
        controller.enqueue(encoder.encode(epilogue));
        controller.close();
      }
    },
    cancel(reason) {
      phase = "done";
      signal?.removeEventListener("abort", onAbort);
      cancelBody(reason);
    },
  });
  return new Response(stream, {
    status: options.status ?? 200,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
