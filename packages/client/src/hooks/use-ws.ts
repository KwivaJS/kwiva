// useWsSubscription + useConnectionState (M4, batch 4.4).
//
// `useWsSubscription(routeId, args?)` opens a subscription socket to the WS
// route and tracks `{ data, error, status }`: `data` is the latest event
// (persists across reconnects), `error` the last non-abort failure, `status`
// `idle` (connecting/waiting) | `active` | `error` | `completed` (server
// closed cleanly). Reconnects automatically on drops; teardown (unmount,
// route/args change) closes locally without reconnecting. `send` pushes
// client→server messages (the generator's iterator side).
//
// `useConnectionState()` reports the aggregate across live sockets:
// `connecting` | `connected` | `disconnected`.

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import {
  aggregateStatus,
  connectRoute,
  onAggregateStatus,
  type ConnectionStatus,
  type ReconnectPolicy,
  type WsSocketStatus,
} from "./connection";
import { getClientSnapshot } from "../client";
import { canonicalArgs } from "../route-codec";

/**
 * Order-stable JSON key: object keys are sorted (arrays keep their order), so
 * an equal value with different key order does not restart the effect.
 */
function stableKey(value: unknown): string {
  return JSON.stringify(
    value === undefined ? null : canonicalArgs(value as Record<string, unknown>)
  );
}

export interface WsSubscriptionOptions {
  query?: Record<string, string>;
  reconnect?: Partial<ReconnectPolicy>;
  protocols?: string | string[];
  /** WebSocket implementation (defaults to the global; tests inject). */
  webSocket?: typeof WebSocket;
}

export interface WsSubscriptionResult {
  data: unknown;
  error: Error | null;
  status: WsSocketStatus;
  send: (data: unknown) => void;
}

/**
 * Subscribe to a server-pushed stream: `useWsSubscription("ChatController.feed",
 * { params: { roomId } })`.
 */
export function useWsSubscription(
  routeId: string,
  args?: Record<string, unknown>,
  opts: WsSubscriptionOptions = {}
): WsSubscriptionResult {
  const [data, setData] = useState<unknown>(undefined);
  const [error, setError] = useState<Error | null>(null);
  const [status, setStatus] = useState<WsSocketStatus>("idle");
  const socketRef = useRef<{ send(data: unknown): void; close(): void } | null>(
    null
  );
  const argsKey = stableKey(args);
  const queryKey = stableKey(opts.query);
  const reconnectKey = stableKey(opts.reconnect);
  const protocolsKey = stableKey(opts.protocols);
  const webSocket = opts.webSocket;

  useEffect(() => {
    let wsUrl: string | undefined;
    let routes: Record<string, { method: string; path: string }>;
    try {
      const snapshot = getClientSnapshot();
      wsUrl = snapshot.wsUrl;
      routes = snapshot.routes;
    } catch (error: unknown) {
      setError(error instanceof Error ? error : new Error(String(error)));
      setStatus("error");
      return;
    }
    if (wsUrl === undefined || wsUrl === "") {
      setError(new Error("client.websocket.url is not configured"));
      setStatus("error");
      return;
    }
    const parsed =
      argsKey === "null"
        ? undefined
        : (JSON.parse(argsKey) as Record<string, unknown>);
    const socket = connectRoute(routeId, parsed, {
      baseUrl: wsUrl,
      routes,
      query: queryKey === "null" ? undefined : JSON.parse(queryKey),
      reconnect:
        reconnectKey === "null"
          ? undefined
          : (JSON.parse(reconnectKey) as Partial<ReconnectPolicy>),
      protocols: protocolsKey === "null" ? undefined : JSON.parse(protocolsKey),
      webSocket,
      handlers: {
        onEvent: (event: unknown) => {
          setData(event);
        },
        onError: (failure: Error) => {
          setError(failure);
        },
        onStatus: (next: WsSocketStatus) => {
          setStatus(next);
        },
      },
    });
    socketRef.current = socket;
    return () => {
      socketRef.current = null;
      socket.close();
    };
  }, [routeId, argsKey, queryKey, reconnectKey, protocolsKey, webSocket]);

  const send = useCallback((payload: unknown): void => {
    const socket = socketRef.current;
    if (socket === null) throw new Error("WebSocket is not connected");
    socket.send(payload);
  }, []);

  return { data, error, status, send };
}

/** Track the aggregate WebSocket connection state. */
export function useConnectionState(): { status: ConnectionStatus } {
  const status = useSyncExternalStore(
    onAggregateStatus,
    aggregateStatus,
    aggregateStatus
  );
  return { status };
}
