// ClientConfig — the `src/config/client.ts` section type (M4, batch 4.3).
//
// No `defineClient` factory (ADR-0013): the singleton is config-built.
// Hand-written validator (throws `TypeError`); valibot stays out to keep the
// client dependency surface minimal (the seal permits it, the weight is not
// needed for a config shape).

/** WebSocket link options. */
export interface WebSocketConfig {
  url: string;
  reconnect?: {
    enabled?: boolean;
    /** Fixed delay in ms, or per-attempt (0 = immediate first retry). */
    delay?: number | ((info: { attempt: number }) => number);
    maxAttempts?: number;
  };
  headers?: Record<string, string> | (() => Record<string, string>);
}

/** Error observer (logging, toasts) — calls still throw after it runs. */
export type ClientErrorHook = (error: ClientErrorShape) => void;

/** Normalized framework error shape thrown by client calls. */
export interface ClientErrorShape {
  code: string;
  message: string;
  requestId?: string;
  fields?: Record<string, unknown>;
  status: number;
}

/** The `client` section of `src/config/`. */
export interface ClientConfig {
  /** The app origin the client talks to. */
  baseUrl: string;
  /** Default headers attached to every call. */
  headers?: Record<string, string> | (() => Record<string, string>);
  /** Cookie behavior for session-based auth. */
  credentials?: RequestCredentials;
  /** Custom fetch adapter (tests, server rendering, edge). */
  fetch?: typeof fetch;
  /** Global error normalization hook. */
  onError?: ClientErrorHook;
  websocket?: WebSocketConfig;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(path: string, expected: string, actual: unknown): never {
  throw new TypeError(
    `invalid client config: ${path} must be ${expected}, got ${String(actual)}`
  );
}

/**
 * Validate a `client` config section. Throws `TypeError` on any shape
 * violation; narrows to `ClientConfig` on success.
 */
export function validateClientConfig(
  section: unknown
): asserts section is ClientConfig {
  if (!isRecord(section)) fail("client", "an object", section);
  if (typeof section.baseUrl !== "string" || section.baseUrl === "") {
    fail("baseUrl", "a non-empty string", section.baseUrl);
  }
  if (
    section.headers !== undefined &&
    typeof section.headers !== "function" &&
    !isRecord(section.headers)
  ) {
    fail("headers", "an object or function", section.headers);
  }
  if (
    section.credentials !== undefined &&
    section.credentials !== "omit" &&
    section.credentials !== "same-origin" &&
    section.credentials !== "include"
  ) {
    fail(
      "credentials",
      'one of "omit" | "same-origin" | "include"',
      section.credentials
    );
  }
  if (section.fetch !== undefined && typeof section.fetch !== "function") {
    fail("fetch", "a function", section.fetch);
  }
  if (section.onError !== undefined && typeof section.onError !== "function") {
    fail("onError", "a function", section.onError);
  }
  if (section.websocket !== undefined) {
    const ws = section.websocket;
    if (!isRecord(ws)) fail("websocket", "an object", ws);
    if (typeof ws.url !== "string" || ws.url === "") {
      fail("websocket.url", "a non-empty string", ws.url);
    }
    if (ws.reconnect !== undefined) {
      if (!isRecord(ws.reconnect)) {
        fail("websocket.reconnect", "an object", ws.reconnect);
      }
      if (
        ws.reconnect.enabled !== undefined &&
        typeof ws.reconnect.enabled !== "boolean"
      ) {
        fail("websocket.reconnect.enabled", "a boolean", ws.reconnect.enabled);
      }
      if (
        ws.reconnect.delay !== undefined &&
        typeof ws.reconnect.delay !== "function" &&
        typeof ws.reconnect.delay !== "number"
      ) {
        fail(
          "websocket.reconnect.delay",
          "a number or function",
          ws.reconnect.delay
        );
      }
      if (
        ws.reconnect.maxAttempts !== undefined &&
        (!Number.isInteger(ws.reconnect.maxAttempts) ||
          (ws.reconnect.maxAttempts as number) < 1)
      ) {
        fail(
          "websocket.reconnect.maxAttempts",
          "an integer >= 1",
          ws.reconnect.maxAttempts
        );
      }
    }
    if (
      ws.headers !== undefined &&
      typeof ws.headers !== "function" &&
      !isRecord(ws.headers)
    ) {
      fail("websocket.headers", "an object or function", ws.headers);
    }
  }
}
