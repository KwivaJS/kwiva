// Streaming SSR — the shell is sent immediately, the React tree streams
// (Suspense boundaries flush progressively). R2b Wave 3.

import { renderToReadableStream } from "react-dom/server";
import type { ReactElement } from "react";

import {
  documentEpilogue,
  documentPrologue,
  documentPrologueWithSeed,
  type HydrationSeed,
} from "./renderer";

export interface StreamPageOptions {
  readonly head: string;
  readonly tree: ReactElement | null;
  readonly seed: HydrationSeed;
  readonly clientScript: string;
  readonly extraScripts?: ReadonlyArray<string>;
  readonly onError?: (error: unknown) => void;
  /** Emit the seed in the prologue so hydration can start before data flushes. */
  readonly earlySeed?: boolean;
  readonly status?: number;
}

/**
 * Render the document as a stream. The returned response has no
 * `content-length`; HTTP servers chunk it.
 */
export async function streamPage(
  options: StreamPageOptions
): Promise<Response> {
  const body = await (options.onError === undefined
    ? renderToReadableStream(options.tree)
    : renderToReadableStream(options.tree, { onError: options.onError }));
  const encoder = new TextEncoder();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const prologue =
          options.earlySeed === true
            ? documentPrologueWithSeed(options.head, options.seed)
            : documentPrologue(options.head);
        controller.enqueue(encoder.encode(prologue));
        reader = body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value !== undefined) controller.enqueue(value);
        }
        controller.enqueue(
          encoder.encode(
            documentEpilogue({
              seed: options.seed,
              clientScript: options.clientScript,
              ...(options.extraScripts !== undefined
                ? { extraScripts: options.extraScripts }
                : {}),
              omitSeed: options.earlySeed === true,
            })
          )
        );
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
    cancel() {
      // Propagate consumer cancellation to React's reader.
      void reader?.cancel();
    },
  });
  return new Response(stream, {
    status: options.status ?? 200,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
