// WebSocket routes — `api.ws()` compiled to Elysia `.ws()` (ADR-0011).
//
// Verified against `elysia@2.0.0-beta.30` + `elysia/websocket`:
// - `beforeHandle` fires on the upgrade handshake AND per message; the
//   upgrade pass is the one with `body === undefined`. Only the upgrade pass
//   runs the Kwiva pipeline (input validation, middleware, resolvers).
//   Returning a `Response` rejects the upgrade with that HTTP response.
// - Never mutate `elysiaCtx.store` in the WS `beforeHandle` (breaks the
//   upgrade); the Kwiva ctx is carried upgrade → `open` in a WeakMap keyed by
//   the upgrade `Request` (identity is shared: `ws.data.elysia.request`).
// - Route methods use private state: invoke `.ws()` via `.call(app, …)`.
// - The handler is an async generator: yields go server → client, and each
//   `yield` expression evaluates to the next client → server message.

import { Elysia } from "elysia";
import { websocket as wsPlugin } from "elysia/websocket";

import type { AppContext } from "@kwiva/core";

import type { RouteDefinition } from "../controller/define-controller";
import { buildCtx, headersRecord, type HttpContext } from "../pipeline/context";
import { toErrorResponse } from "../pipeline/error-map";
import {
  applyResolvers,
  parsePart,
  runMiddleware,
  splitInput,
} from "../pipeline/lifecycle";
import { createChannelHandle, type ChannelHandle } from "./channel";
import { createPresenceHandle, type PresenceHandle } from "./presence";
import { AsyncQueue } from "./queue";

/** Handler ctx for WS routes: HTTP ctx plus the socket and pub/sub handles. */
export interface WsContext extends HttpContext {
  ws: unknown;
  presence: PresenceHandle;
  channel: ChannelHandle;
}

/** Upgrade-built Kwiva ctx, carried to `open` by upgrade-Request identity. */
const upgraded = new WeakMap<Request, HttpContext>();

interface ConnState {
  kwiva: HttpContext;
  inbound: AsyncQueue<unknown>;
  cleanups: Array<() => void>;
  gen?: AsyncGenerator<unknown, unknown, unknown>;
  closed: boolean;
}

/**
 * Live connections. Keyed by `ws.data` — Elysia 2 hands a fresh `ws` wrapper
 * to each hook (`open`/`message`/`close` identities differ), but `ws.data`
 * is the same object for the lifetime of the connection.
 */
const conns = new WeakMap<object, ConnState>();
const wsReady = new WeakSet<object>();

function connKey(ws: object): object {
  return (ws as { data?: object }).data ?? ws;
}

function paramsOf(
  params: Record<string, string | undefined> | undefined
): Record<string, string> {
  const out: Record<string, string> = {};
  if (params === undefined || params === null) return out;
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

interface UpgradeSource {
  body?: unknown;
  request?: Request;
  params?: Record<string, string | undefined>;
  query?: Record<string, unknown>;
}

/**
 * Validate the upgrade request. A WS upgrade is a bodyless GET: only the
 * query/params/headers contract sections apply (body/cookie sections, if
 * declared, are skipped by design).
 */
function validateUpgradeInput(
  route: RouteDefinition,
  source: {
    params: Record<string, string>;
    query: Record<string, unknown>;
    headers: Headers;
  }
): {
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: null;
} {
  let params = source.params;
  let query = source.query;
  if (route.input !== undefined) {
    const parts = splitInput(route.input);
    if (parts.query !== undefined) {
      query = parsePart("query", parts.query, source.query) as Record<
        string,
        unknown
      >;
    }
    if (parts.params !== undefined) {
      params = parsePart("params", parts.params, source.params) as Record<
        string,
        string
      >;
    }
    if (parts.headers !== undefined) {
      parsePart("headers", parts.headers, headersRecord(source.headers));
    }
  }
  return { params, query, body: null };
}

/** Run the Kwiva pipeline for the upgrade handshake (auth gate lives here). */
function compileWsBeforeHandle(
  route: RouteDefinition,
  app: AppContext,
  resolvers: Array<[string, unknown]> | undefined
): (elysiaCtx: object) => Promise<Response | void> {
  return async (elysiaCtx: object) => {
    const source = elysiaCtx as UpgradeSource;
    // Per-message passes carry the message as `body`; only the upgrade
    // pass (no body) runs the pipeline.
    if (source.body !== undefined) return;
    try {
      const request = source.request ?? new Request("http://localhost");
      const validated = validateUpgradeInput(route, {
        params: paramsOf(source.params),
        query: (source.query ?? {}) as Record<string, unknown>,
        headers: request.headers,
      });
      const kwiva = buildCtx(
        {
          request,
          params: validated.params,
          query: validated.query,
          body: undefined,
          store: {},
        },
        app,
        validated
      );
      Object.assign(kwiva.store, app.state ?? {});
      Object.assign(kwiva, app.decorate ?? {});
      const shortCircuit = await runMiddleware(route.middleware, kwiva);
      if (shortCircuit !== null) return shortCircuit;
      for (const fn of route.beforeHandle) {
        const result = await fn(kwiva);
        if (result instanceof Response) return result;
      }
      await applyResolvers(kwiva, resolvers);
      upgraded.set(request, kwiva);
    } catch (error) {
      const requestId = (source.request?.headers.get("x-request-id") ??
        undefined) as string | undefined;
      return toErrorResponse(error, requestId);
    }
  };
}

function decodeBody(body: unknown): unknown {
  if (typeof body === "string") {
    try {
      return JSON.parse(body) as unknown;
    } catch {
      return body;
    }
  }
  if (body instanceof Uint8Array) {
    const text = new TextDecoder().decode(body);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  if (body instanceof ArrayBuffer) {
    const text = new TextDecoder().decode(new Uint8Array(body));
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  return body;
}

function send(ws: { send(data: string): unknown }, value: unknown): void {
  try {
    ws.send(typeof value === "string" ? value : JSON.stringify(value));
  } catch {
    // Socket already closed — the driver/close path handles teardown.
  }
}

/** Run a returned cleanup (`return () => …` from the generator). */
async function finish(value: unknown): Promise<void> {
  if (typeof value === "function") {
    try {
      await (value as () => unknown)();
    } catch {
      // Cleanup failures never propagate to the socket.
    }
  }
}

/** Drive the user generator: yields → client, client messages → `yield`. */
async function drive(state: ConnState, route: RouteDefinition): Promise<void> {
  const ws = (state.kwiva as WsContext).ws as {
    send(data: string): unknown;
    close(code?: number, reason?: string): void;
  };
  let gen: AsyncGenerator<unknown, unknown, unknown>;
  try {
    const started = await route.ws?.(state.kwiva);
    if (started === undefined || started === null) return;
    if (typeof (started as AsyncGenerator<unknown>).next !== "function") {
      send(ws, started);
      return;
    }
    gen = started as AsyncGenerator<unknown, unknown, unknown>;
  } catch {
    try {
      ws.close(1011, "handler failed");
    } catch {
      // ignore
    }
    return;
  }
  state.gen = gen;
  let input: unknown = undefined;
  while (!state.closed) {
    let step: IteratorResult<unknown>;
    try {
      step = await gen.next(input);
    } catch {
      try {
        ws.close(1011, "handler failed");
      } catch {
        // ignore
      }
      break;
    }
    if (step.done === true) {
      await finish(step.value);
      break;
    }
    if (step.value !== undefined) send(ws, step.value);
    input = state.closed ? undefined : await state.inbound.take();
  }
  // A returned generator completes the stream: close cleanly so neither side
  // lingers (the client's close event still runs its own teardown).
  if (!state.closed) {
    try {
      ws.close(1000, "stream completed");
    } catch {
      // Socket already gone — teardown is best-effort.
    }
  }
}

/** Mount `api.ws()` routes: upgrade pipeline + generator bridge. */
export function mountWsRoutes(
  app: Elysia,
  routes: RouteDefinition[],
  appCtx: AppContext,
  resolvers?: Array<[string, unknown]>
): void {
  if (!wsReady.has(app)) {
    app.use(wsPlugin());
    wsReady.add(app);
  }
  const wsMethod = (
    app as unknown as { ws: (path: string, hook: unknown) => void }
  ).ws;
  for (const route of routes) {
    if (route.method !== "WS" || route.ws === undefined) continue;
    const beforeHandle = compileWsBeforeHandle(route, appCtx, resolvers);
    wsMethod.call(app, route.fullPath, {
      // Hidden from the OpenAPI plugin (WS has no HTTP operation).
      detail: { hide: true },
      beforeHandle,
      open: (ws: object) => {
        const elysia = (ws as { data?: { elysia?: UpgradeSource } }).data
          ?.elysia;
        const request = elysia?.request;
        let kwiva = request !== undefined ? upgraded.get(request) : undefined;
        if (kwiva === undefined && elysia?.request !== undefined) {
          // Defensive fallback (upgrade pass skipped): unvalidated ctx.
          const params = paramsOf(elysia.params);
          const query = (elysia.query ?? {}) as Record<string, unknown>;
          kwiva = buildCtx(
            {
              request: elysia.request,
              params,
              query,
              body: undefined,
              store: {},
            },
            appCtx,
            { params, query, body: null }
          );
        }
        if (kwiva === undefined) return;
        const state: ConnState = {
          kwiva,
          inbound: new AsyncQueue<unknown>(),
          cleanups: [],
          closed: false,
        };
        const scoped = kwiva as WsContext;
        scoped.ws = ws;
        scoped.presence = createPresenceHandle((fn) => {
          state.cleanups.push(fn);
        });
        scoped.channel = createChannelHandle({
          getSession: () =>
            (kwiva as unknown as { session?: unknown }).session ?? null,
          onCleanup: (fn) => {
            state.cleanups.push(fn);
          },
        });
        conns.set(connKey(ws), state);
        void drive(state, route);
      },
      message: (ws: object, body: unknown) => {
        const state = conns.get(connKey(ws));
        if (state === undefined || state.closed) return;
        state.inbound.push(decodeBody(body));
      },
      close: (ws: object) => {
        const state = conns.get(connKey(ws));
        if (state === undefined || state.closed) return;
        state.closed = true;
        for (const fn of state.cleanups) {
          try {
            fn();
          } catch {
            // ignore
          }
        }
        state.inbound.close();
        conns.delete(connKey(ws));
        if (state.gen !== undefined) {
          const gen = state.gen;
          void (async () => {
            try {
              const ret = await gen.return(undefined);
              await finish(ret.value);
            } catch {
              // ignore
            }
          })();
        }
      },
    });
  }
}
