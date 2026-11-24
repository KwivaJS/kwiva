// Socket event binding — shared by the native WebSocket transport.
// Kept separate so `connection.ts` stays within the 400-line file budget.

import type { SocketHandlers } from "./connection";

/** Minimal config needed to bind socket events. */
export interface SocketEventConfig {
  readonly routeId: string;
  readonly onEvent: SocketHandlers["onEvent"];
  readonly setStatus: (status: "active" | "error") => void;
  readonly fail: (error: Error) => void;
}

/** Parse + dispatch one incoming frame (non-JSON strings stay raw). */
export function dispatchFrame(
  event: MessageEvent,
  onEvent: SocketHandlers["onEvent"],
  fail: (error: Error) => void
): void {
  try {
    onEvent?.(
      typeof event.data === "string" ? JSON.parse(event.data) : event.data
    );
  } catch (error: unknown) {
    fail(
      error instanceof Error
        ? error
        : new Error(`invalid WS frame: ${String(error)}`)
    );
  }
}

/** Bind the four socket events with stale-socket guards. */
export function bindSocketEvents(
  current: WebSocket,
  config: SocketEventConfig,
  handlers: {
    isCurrent(): boolean;
    onOpen(): void;
    onClose(event: CloseEvent): void;
  }
): void {
  current.onopen = () => {
    if (handlers.isCurrent()) handlers.onOpen();
  };
  current.onmessage = (event: MessageEvent) => {
    if (handlers.isCurrent()) dispatchFrame(event, config.onEvent, config.fail);
  };
  current.onerror = () => {
    if (!handlers.isCurrent()) return;
    config.setStatus("error");
    config.fail(new Error(`WebSocket error on "${config.routeId}"`));
  };
  current.onclose = (event: CloseEvent) => {
    if (handlers.isCurrent()) handlers.onClose(event);
  };
}
