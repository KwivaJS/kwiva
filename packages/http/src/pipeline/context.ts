// Request context — Kwiva `ctx` built per request (11-server.md).
//
// Extends core's `RequestContext` with HTTP specifics: validated `input`,
// headers/cookies, `redirect()`, `waitUntil()`. `session`/`user` stay null
// until M5 (auth) populates them. Methods are closures (no `this`), so
// middleware spreading (`next({ ...ctx, user })`) keeps working.

import {
  createContext,
  type AppContext,
  type RequestContextWith,
  type Session,
  type User,
} from "@kwiva/core";

import { stream, type StreamOptions, type StreamSetup } from "../stream";

export interface HttpInput {
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: unknown;
  headers?: Record<string, string | undefined>;
  cookies?: Record<string, string>;
}

export type HttpContext = RequestContextWith<{
  input: HttpInput;
  headers: Record<string, string | undefined>;
  cookies: Record<string, string | undefined>;
  /** Auth session (M5): null until `requireAuth` resolves one. */
  session: Session | null;
  /** Auth user (M5): null until `requireAuth` resolves one. */
  user: User | null;
  /**
   * Ability check (M5): populated by `requireAuth` (`ctx.can("posts.update",
   * post)`); undefined on requests that never passed through auth.
   */
  can?: (ability: string, resource?: unknown) => boolean;
  redirect(path: string, status?: number): Response;
  waitUntil(promise: Promise<unknown>): void;
  /** Open an SSE stream (`handler: ({ stream }) => stream((events) => …)`). */
  stream(setup: StreamSetup, options?: StreamOptions): Response;
}>;

/** Parse a Cookie header into a record. */
export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key !== "") out[key] = decodeURIComponent(value);
  }
  return out;
}

export function headersRecord(
  headers: Headers
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  headers.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

export interface ElysiaContextLike {
  request?: Request;
  params?: Record<string, string | undefined>;
  query?: Record<string, unknown>;
  body?: unknown;
  store?: Record<string, unknown>;
}

/** Build the Kwiva ctx from an Elysia route context + validated input. */
export function buildCtx(
  elysia: ElysiaContextLike,
  app: AppContext,
  input: HttpInput
): HttpContext {
  const request = elysia.request ?? new Request("http://localhost");
  const base = createContext(request, app);
  const pending = new Set<Promise<unknown>>();
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(elysia.params ?? {})) {
    if (value !== undefined) params[key] = value;
  }
  const ctx: HttpContext = {
    ...base,
    params,
    query: (elysia.query ?? {}) as Record<string, string>,
    body: elysia.body,
    input,
    headers: headersRecord(request.headers),
    cookies: parseCookies(request.headers.get("cookie")),
    session: null,
    user: null,
    store: (elysia.store ?? {}) as Record<string, unknown>,
    redirect: (path: string, status = 302) =>
      new Response(null, { status, headers: { location: path } }),
    stream: (setup: StreamSetup, options?: StreamOptions) =>
      stream(setup, {
        ...options,
        lastEventId:
          request.headers.get("last-event-id") ?? options?.lastEventId,
      }),
    waitUntil: (promise: Promise<unknown>) => {
      pending.add(promise);
      void promise
        .catch((error: unknown) => {
          app.logger.error("waitUntil task failed", {
            error: error instanceof Error ? error.message : String(error),
          });
        })
        .finally(() => {
          pending.delete(promise);
        });
    },
  };
  pendingByCtx.set(ctx, pending);
  return ctx;
}

const pendingByCtx = new WeakMap<object, Set<Promise<unknown>>>();

/** Drain pending `waitUntil` tasks (tests + graceful shutdown). */
export async function drainWaitUntil(ctx: HttpContext): Promise<void> {
  const pending = pendingByCtx.get(ctx);
  if (pending === undefined) return;
  await Promise.allSettled(pending);
}
