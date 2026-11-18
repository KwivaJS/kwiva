// SSE iterable — stream an async iterable as one `data:` frame per item.

import { frame, SSE_HEADERS } from "./frame";
import type { StreamOptions } from "./controller";

/** Stream an async iterable as SSE (one `data:` frame per item). */
export function toSSEResponse(
  iterable: AsyncIterable<unknown>,
  options: StreamOptions = {}
): Response {
  const text = new TextEncoder();
  const iterator = iterable[Symbol.asyncIterator]();
  const body = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      let id = 0;
      try {
        while (true) {
          const step = await iterator.next();
          if (step.done === true) break;
          id += 1;
          ctrl.enqueue(
            text.encode(frame(id, options.event, JSON.stringify(step.value)))
          );
        }
      } catch {
        // Source error or vanished client — end the stream.
      }
      try {
        ctrl.close();
      } catch {
        // Already cancelled.
      }
    },
    async cancel() {
      try {
        await iterator.return?.();
      } catch {
        // ignore
      }
    },
  });
  return new Response(body, { headers: SSE_HEADERS });
}
