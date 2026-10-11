// SSE streaming — `stream()` helper + async-iterable responses
// (11-server.md#streaming-and-server-sent-events). Heartbeats keep proxies
// from closing idle feeds; incrementing `id:` fields let clients resume
// with `Last-Event-ID`; the setup cleanup runs when the client goes away.

export type StreamCleanup = () => void;

export interface StreamController {
  /** The client's `Last-Event-ID`, if it reconnected. */
  readonly lastEventId: string | undefined;
  /** False once the client disconnected. */
  readonly closed: boolean;
  /** Send one event (serialized as an SSE `data:` frame). */
  enqueue(event: unknown): void;
  /** End the stream (runs the setup cleanup). */
  close(): void;
}

export type StreamSetup = (
  controller: StreamController
) => StreamCleanup | void;

export interface StreamOptions {
  /** Heartbeat comment interval (default 15000ms; 0 disables). */
  heartbeatMs?: number;
  /** SSE `event:` name applied to every frame. */
  event?: string;
  /** Resume point for reconnecting clients. */
  lastEventId?: string;
}

const SSE_HEADERS = {
  "content-type": "text/event-stream",
  "cache-control": "no-cache",
  connection: "keep-alive",
};

function frame(id: number, event: string | undefined, data: string): string {
  const name = event === undefined ? "" : `event: ${event}\n`;
  return `id: ${id}\n${name}data: ${data}\n\n`;
}

/** Build an SSE `Response` from a setup callback (the `ctx.stream` helper). */
export function stream(
  setup: StreamSetup,
  options: StreamOptions = {}
): Response {
  const heartbeatMs = options.heartbeatMs ?? 15000;
  const text = new TextEncoder();
  let id = 0;
  let alive = true;
  let timer: ReturnType<typeof setInterval> | undefined;
  const send = (chunk: string): void => {
    if (!alive) return;
    try {
      controller.enqueue(text.encode(chunk));
    } catch {
      // Client gone — `cancel` below performs teardown.
    }
  };
  // Assigned after construction; `send` closes over the binding.
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const api: StreamController = {
    lastEventId: options.lastEventId,
    get closed() {
      return !alive;
    },
    enqueue: (event: unknown) => {
      id += 1;
      send(frame(id, options.event, JSON.stringify(event)));
    },
    close: () => {
      // Only callable after `start` assigned `controller` (from setup on).
      teardown();
      try {
        controller.close();
      } catch {
        // Already closed or cancelled.
      }
    },
  };
  let cleanup: StreamCleanup | void;
  const teardown = (): void => {
    if (!alive) return;
    alive = false;
    if (timer !== undefined) clearInterval(timer);
    if (typeof cleanup === "function") {
      try {
        cleanup();
      } catch {
        // Cleanup failures never propagate to the socket.
      }
    }
  };
  const body = new ReadableStream<Uint8Array>({
    start(ctrl) {
      controller = ctrl;
      cleanup = setup(api);
      if (heartbeatMs > 0) {
        timer = setInterval(() => send(": ping\n\n"), heartbeatMs);
      }
    },
    cancel() {
      teardown();
    },
  });
  return new Response(body, { headers: SSE_HEADERS });
}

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
