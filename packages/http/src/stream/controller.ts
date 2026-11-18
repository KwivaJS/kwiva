// SSE controller — `stream()` builds a `Response` from a setup callback with
// incrementing `id:` fields (resumable via `Last-Event-ID`), heartbeat
// keep-alives, and a cleanup that runs when the client goes away.

import { frame, SSE_HEADERS } from "./frame";
import { startHeartbeat } from "./heartbeat";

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

/** Build an SSE `Response` from a setup callback (the `ctx.stream` helper). */
export function stream(
  setup: StreamSetup,
  options: StreamOptions = {}
): Response {
  const heartbeatMs = options.heartbeatMs ?? 15000;
  const text = new TextEncoder();
  let id = 0;
  let alive = true;
  let stopHeartbeat: (() => void) | undefined;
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
    stopHeartbeat?.();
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
      stopHeartbeat = startHeartbeat(() => send(": ping\n\n"), heartbeatMs);
    },
    cancel() {
      teardown();
    },
  });
  return new Response(body, { headers: SSE_HEADERS });
}
