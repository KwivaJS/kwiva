// WebSocket connections — per-subscription sockets with reconnect (M4, 4.4).
//
// `connectRoute(routeId, args, handlers)` opens a socket to the WS route's
// path (params substituted, query appended) over the configured
// `websocket.url`. Unexpected drops reconnect with backoff (attempts,
// delay, maxAttempts from config, per-call opts win); clean server closes
// complete the stream; unmount closes locally. Cookie sessions ride the
// upgrade automatically (`credentials` is a browser default for WS).
//
// A live-socket registry feeds `useConnectionState`'s aggregate status.

import { substitutePath } from "../client";

export type WsSocketStatus = "idle" | "active" | "error" | "completed";

/** Aggregate status across live sockets (`useConnectionState`). */
export type ConnectionStatus = "connecting" | "connected" | "disconnected";

/** Reconnect policy (resolved: per-call opts → config → defaults). */
export interface ReconnectPolicy {
  enabled: boolean;
  delay: number | ((info: { attempt: number }) => number);
  maxAttempts: number;
}

/** Handlers for one subscription socket. */
export interface SocketHandlers {
  onEvent?: (event: unknown) => void;
  onError?: (error: Error) => void;
  onStatus?: (status: WsSocketStatus) => void;
}

/** Options for `connectRoute`. */
export interface ConnectRouteOptions {
  baseUrl: string;
  routes: Record<string, { method: string; path: string }>;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  reconnect?: Partial<ReconnectPolicy>;
  handlers?: SocketHandlers;
  protocols?: string | string[];
  /** WebSocket implementation (defaults to the global; tests inject). */
  webSocket?: typeof WebSocket;
}

/** A live subscription socket. */
export interface ManagedSocket {
  /** Send a client→server message (throws unless open). */
  send(data: unknown): void;
  /** Close locally (no reconnect, no completion event). */
  close(): void;
  readonly status: WsSocketStatus;
}

export const DEFAULT_RECONNECT: ReconnectPolicy = {
  enabled: true,
  delay: 1_000,
  maxAttempts: Number.POSITIVE_INFINITY,
};

export function resolveReconnect(
  override: Partial<ReconnectPolicy> | undefined,
  configured:
    | {
        enabled?: boolean;
        delay?: number | ((info: { attempt: number }) => number);
        maxAttempts?: number;
      }
    | undefined
): ReconnectPolicy {
  return {
    enabled:
      override?.enabled ?? configured?.enabled ?? DEFAULT_RECONNECT.enabled,
    delay: override?.delay ?? configured?.delay ?? DEFAULT_RECONNECT.delay,
    maxAttempts:
      override?.maxAttempts ??
      configured?.maxAttempts ??
      DEFAULT_RECONNECT.maxAttempts,
  };
}

export function reconnectDelayMs(
  policy: ReconnectPolicy,
  attempt: number
): number {
  return typeof policy.delay === "function"
    ? policy.delay({ attempt })
    : policy.delay;
}

// ---------------------------------------------------------------------------
// Live-socket registry (aggregate status)
// ---------------------------------------------------------------------------

type StatusListener = (status: ConnectionStatus) => void;

const liveSockets = new Set<{ status: WsSocketStatus }>();
const statusListeners = new Set<StatusListener>();

/** Aggregate across live sockets (active > error > idle/completed). */
export function aggregateStatus(): ConnectionStatus {
  let seenError = false;
  for (const socket of liveSockets) {
    if (socket.status === "active") return "connected";
    if (socket.status === "error") seenError = true;
  }
  return seenError ? "connecting" : "disconnected";
}

function publishAggregate(): void {
  const status = aggregateStatus();
  // Copy: listeners may unsubscribe mid-publish (reentrancy safety).
  // eslint-disable-next-line eslint-plugin-unicorn/no-useless-spread
  for (const listener of [...statusListeners]) listener(status);
}

/** Subscribe to aggregate status (returns unsubscribe). */
export function onAggregateStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

function trackSocket(record: { status: WsSocketStatus }): () => void {
  liveSockets.add(record);
  publishAggregate();
  return () => {
    liveSockets.delete(record);
    publishAggregate();
  };
}

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function buildUrl(
  baseUrl: string,
  path: string,
  params: Record<string, string> | undefined,
  routeId: string,
  query?: Record<string, string>
): string {
  const segments = substitutePath(path, params, routeId);
  const cleanBase = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  const url = `${cleanBase}/${segments.map(encodeURIComponent).join("/")}`;
  if (query === undefined) return url;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) search.set(key, value);
  const suffix = search.toString();
  return suffix === "" ? url : `${url}?${suffix}`;
}

/** Per-connection callbacks shared by the errored factory + transport. */
interface ConnectionContext {
  record: { status: WsSocketStatus };
  untrack: () => void;
  setStatus: (status: WsSocketStatus) => void;
  fail: (error: Error) => void;
}

/** A socket that failed before opening: reports the error on the next tick. */
function erroredSocket(error: Error, ctx: ConnectionContext): ManagedSocket {
  queueMicrotask(() => {
    ctx.setStatus("error");
    ctx.fail(error);
  });
  return {
    send: () => {
      throw error;
    },
    close: () => {
      ctx.untrack();
    },
    get status() {
      return ctx.record.status;
    },
  };
}

interface TransportConfig extends ConnectionContext {
  routeId: string;
  url: string;
  protocols?: string | string[];
  WebSocketImpl: typeof WebSocket;
  policy: ReconnectPolicy;
  onEvent: SocketHandlers["onEvent"];
}

interface Transport {
  start(): void;
  send(data: unknown): void;
  close(): void;
}

/** Parse + dispatch one incoming frame (non-JSON strings stay raw). */
function dispatchFrame(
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

/** Open/reconnect/close lifecycle for a subscription socket. */
function createTransport(config: TransportConfig): Transport {
  const { routeId, url, policy, WebSocketImpl, setStatus, fail, untrack } =
    config;
  let socket: WebSocket | undefined;
  let attempt = 0;
  let closedLocally = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const clearTimer = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const scheduleReconnect = (): void => {
    if (closedLocally || !policy.enabled) return;
    if (attempt >= policy.maxAttempts) return;
    clearTimer();
    timer = setTimeout(
      () => {
        timer = undefined;
        open();
      },
      reconnectDelayMs(policy, attempt + 1)
    );
  };

  const open = (): void => {
    if (closedLocally) return;
    attempt += 1;
    try {
      socket = new WebSocketImpl(url, config.protocols as string[]);
    } catch (error: unknown) {
      fail(asError(error));
      scheduleReconnect();
      return;
    }
    const current = socket;
    current.onopen = () => {
      if (current !== socket) return;
      attempt = 0;
      setStatus("active");
    };
    current.onmessage = (event: MessageEvent) => {
      if (current !== socket) return;
      dispatchFrame(event, config.onEvent, fail);
    };
    current.onerror = () => {
      if (current !== socket) return;
      setStatus("error");
      fail(new Error(`WebSocket error on "${routeId}"`));
    };
    current.onclose = (event: CloseEvent) => {
      if (current !== socket) return;
      socket = undefined;
      if (closedLocally) return;
      if (event.code === 1000) {
        setStatus("completed");
        untrack();
        return;
      }
      setStatus("error");
      scheduleReconnect();
    };
  };

  return {
    start(): void {
      open();
    },
    send(data: unknown): void {
      if (socket === undefined || socket.readyState !== WebSocketImpl.OPEN) {
        throw new Error(`WebSocket for "${routeId}" is not open`);
      }
      socket.send(typeof data === "string" ? data : JSON.stringify(data));
    },
    close(): void {
      closedLocally = true;
      clearTimer();
      try {
        socket?.close(1000, "client close");
      } catch {
        // Already gone — teardown is best-effort.
      }
      socket = undefined;
      untrack();
    },
  };
}

/**
 * Open a subscription socket to a WS route. Returns the managed socket;
 * status flows through `handlers.onStatus` and the aggregate registry.
 */
export function connectRoute(
  routeId: string,
  args: Record<string, unknown> | undefined,
  options: ConnectRouteOptions
): ManagedSocket {
  const entry = options.routes[routeId];
  const record: { status: WsSocketStatus } = { status: "idle" };
  const untrack = trackSocket(record);
  const handlers = options.handlers ?? {};

  const ctx: ConnectionContext = {
    record,
    untrack,
    setStatus: (status) => {
      record.status = status;
      handlers.onStatus?.(status);
      publishAggregate();
    },
    fail: (error) => {
      handlers.onError?.(error);
    },
  };

  if (entry === undefined) {
    return erroredSocket(
      new Error(`unknown WS route "${routeId}" (regenerate the route tree?)`),
      ctx
    );
  }
  if (entry.method.toUpperCase() !== "WS") {
    return erroredSocket(
      new Error(`route "${routeId}" is not a WebSocket route`),
      ctx
    );
  }

  const params = args?.["params"] as Record<string, string> | undefined;
  const query = args?.["query"] as Record<string, string> | undefined;
  let url: string;
  try {
    url = buildUrl(
      options.baseUrl,
      entry.path,
      params,
      routeId,
      query ?? options.query
    );
  } catch (error: unknown) {
    return erroredSocket(asError(error), ctx);
  }

  const transport = createTransport({
    ...ctx,
    routeId,
    url,
    protocols: options.protocols,
    WebSocketImpl: options.webSocket ?? WebSocket,
    policy: resolveReconnect(options.reconnect, undefined),
    onEvent: handlers.onEvent,
  });
  transport.start();

  return {
    send: transport.send,
    close: transport.close,
    get status() {
      return record.status;
    },
  };
}
