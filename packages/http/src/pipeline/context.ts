// Request context — Kwiva `ctx` built per request (11-server.md).
//
// Extends core's `RequestContext` with HTTP specifics: validated `input`,
// headers/cookies, `redirect()`, `waitUntil()`. `session`/`user` stay null
// until M5 (auth) populates them. Methods are closures (no `this`), so
// middleware spreading (`next({ ...ctx, user })`) keeps working.
//
// Also hosts the request-context helpers shared by the pipeline: the stashed
// ctx accessors, the input-section splitter, and the raw-input normalizers
// (`paramsOf`/`headersOf`/`cookiesOf`) consumed by `pipeline/input.ts` and the
// WebSocket upgrade path.

import {
  createContext,
  type AppContext,
  type QueryValues,
  type RequestContextWith,
  type Session,
  type User,
} from "@kwiva/core";

import { stream, type StreamOptions, type StreamSetup } from "../stream";
import type { ContractRawInput } from "../controller/define-contract";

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
  /** Route model bindings (`api.get("/:post", { bind: { post: Post } })`). */
  bound: Record<string, unknown>;
  /** Client address (proxy headers honored) — rate limiting + logging. */
  ip: string;
  /** Set one response header (applied by the pipeline finalizer). */
  header(name: string, value: string): void;
  /** Merge response headers. */
  setHeaders(headers: Record<string, string>): void;
  json(data: unknown, init?: ResponseInit): Response;
  text(body: string, init?: ResponseInit): Response;
  /** HTML response (`text/html; charset=utf-8`) for simple handlers. */
  html(body: string, init?: ResponseInit): Response;
  noContent(): Response;
  redirect(path: string, status?: number): Response;
  waitUntil(promise: Promise<unknown>): void;
  /** Open an SSE stream (`handler: ({ stream }) => stream((events) => …)`). */
  stream(setup: StreamSetup, options?: StreamOptions): Response;
}>;

const KWIVA = Symbol.for("kwiva.ctx");

/** Response headers staged on a ctx (applied by `applyHeaders`). */
const headerBag = new WeakMap<object, Map<string, string>>();

function headersOfCtx(ctx: object): Map<string, string> {
  let bag = headerBag.get(ctx);
  if (bag === undefined) {
    bag = new Map();
    headerBag.set(ctx, bag);
  }
  return bag;
}

/** Merge staged headers onto a Response (identity when none were staged). */
export function applyHeaders<T extends Response>(ctx: object, response: T): T {
  const bag = headerBag.get(ctx);
  if (bag === undefined || bag.size === 0) return response;
  // Responses we create are mutable; avoid cloning the whole response just to
  // set a header. Immutable responses (e.g. from fetch) need the clone path.
  try {
    for (const [name, value] of bag) response.headers.set(name, value);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    for (const [name, value] of bag) headers.set(name, value);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    }) as T;
  }
}

/** True when the ctx has staged response headers. */
export function hasHeaders(ctx: object): boolean {
  const bag = headerBag.get(ctx);
  return bag !== undefined && bag.size > 0;
}

/** Read the per-request Kwiva ctx stashed on the Elysia context. */
export function tryGetKwiva(elysiaCtx: object): HttpContext | undefined {
  return (elysiaCtx as Record<symbol, unknown>)[KWIVA] as
    HttpContext | undefined;
}

export function getKwiva(elysiaCtx: object): HttpContext {
  const existing = tryGetKwiva(elysiaCtx);
  if (existing === undefined)
    throw new Error("Kwiva context not initialized for this request");
  return existing;
}

/** Stash the Kwiva ctx on the Elysia context for later phases. */
export function stashKwiva(elysiaCtx: object, ctx: HttpContext): void {
  (elysiaCtx as Record<symbol, unknown>)[KWIVA] = ctx;
}

export { KWIVA };

/** The five input contract sections (single home for `splitInput`). */
export const SECTION_KEYS = [
  "body",
  "query",
  "params",
  "headers",
  "cookie",
] as const;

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
  query?: QueryValues;
  body?: unknown;
  store?: Record<string, unknown>;
}

export interface ElysiaContextSource {
  request?: Request;
  params?: Record<string, string | undefined>;
  query?: QueryValues;
  body?: unknown;
  store?: Record<string, unknown>;
}

/** Keep defined params only (drop `undefined` from the Elysia record). */
export function paramsOf(
  params: Record<string, string | undefined> | undefined
): Record<string, string> {
  const out: Record<string, string> = {};
  if (params === undefined || params === null) return out;
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

// A request is walked by buildCtx, `prepare`, and validation. Parse once.
const headersByRequest = new WeakMap<
  Request,
  Record<string, string | undefined>
>();
const cookiesByRequest = new WeakMap<Request, Record<string, string>>();

export function headersOf(
  request: Request | undefined
): Record<string, string | undefined> {
  if (request === undefined) return {};
  const cached = headersByRequest.get(request);
  if (cached !== undefined) return cached;
  const parsed = headersRecord(request.headers);
  headersByRequest.set(request, parsed);
  return parsed;
}

export function cookiesOf(
  request: Request | undefined
): Record<string, string> {
  if (request === undefined) return {};
  const cached = cookiesByRequest.get(request);
  if (cached !== undefined) return cached;
  const parsed = parseCookies(request.headers.get("cookie"));
  cookiesByRequest.set(request, parsed);
  return parsed;
}

/** Split an input contract into per-part schemas (valibot/zod objects). */
export function splitInput(input: unknown): {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
  cookie?: unknown;
} {
  if (typeof input !== "object" || input === null) {
    throw new Error(
      "route input must be an object schema with body/query/params/headers/cookie sections"
    );
  }
  const record = input as Record<string, unknown>;
  // Valibot: `.entries`; Zod: `.shape` (getter or object).
  const entries =
    (record["entries"] as Record<string, unknown> | undefined) ??
    (typeof record["shape"] === "function"
      ? ((record as { shape(): unknown }).shape() as Record<string, unknown>)
      : (record["shape"] as Record<string, unknown> | undefined));
  if (entries === undefined || typeof entries !== "object") {
    throw new Error(
      "route input must be an object schema with body/query/params/headers/cookie sections"
    );
  }
  const parts: Record<string, unknown> = {};
  for (const key of SECTION_KEYS) {
    if (entries[key] !== undefined) parts[key] = entries[key];
  }
  return parts;
}

/** The five input sections, split once at route compile time. */
export type InputParts = ReturnType<typeof splitInput>;

/** Raw request parts handed to a contract `prepare` hook. */
export function rawInputOf(source: {
  request?: Request;
  params?: Record<string, string | undefined>;
  query?: Record<string, unknown>;
  body?: unknown;
}): ContractRawInput {
  return {
    params: paramsOf(source.params),
    query: source.query ?? {},
    body: source.body,
    headers: headersOf(source.request),
    cookies: cookiesOf(source.request),
  };
}

/** Merge a `prepare` result over raw input (defined values win). */
export function definedOverrides(
  prepared: Partial<ContractRawInput> | void
): Partial<ContractRawInput> | undefined {
  if (prepared === undefined) return undefined;
  const out: Partial<ContractRawInput> = {};
  if (prepared.params !== undefined) out.params = prepared.params;
  if (prepared.query !== undefined) out.query = prepared.query;
  if (prepared.body !== undefined) out.body = prepared.body;
  if (prepared.headers !== undefined) out.headers = prepared.headers;
  if (prepared.cookies !== undefined) out.cookies = prepared.cookies;
  return out;
}

export function sourceOf(
  elysiaCtx: object
): Required<
  Pick<ElysiaContextSource, "request" | "params" | "query" | "body" | "store">
> {
  const raw = elysiaCtx as unknown as Partial<ElysiaContextSource>;
  return {
    request: raw.request ?? new Request("http://localhost"),
    params: raw.params ?? {},
    query: raw.query ?? {},
    body: raw.body,
    store: raw.store ?? {},
  };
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
    query: elysia.query ?? {},
    body: elysia.body,
    input,
    headers: headersOf(request),
    cookies: cookiesOf(request),
    session: null,
    user: null,
    bound: {},
    ip: clientIpOf(request),
    store: (elysia.store ?? {}) as Record<string, unknown>,
    header: (name: string, value: string) => {
      headersOfCtx(ctx).set(name, value);
    },
    setHeaders: (headers: Record<string, string>) => {
      const bag = headersOfCtx(ctx);
      for (const [name, value] of Object.entries(headers)) bag.set(name, value);
    },
    json: (data: unknown, init?: ResponseInit) => Response.json(data, init),
    text: (body: string, init?: ResponseInit) =>
      new Response(body, {
        status: 200,
        ...init,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          ...init?.headers,
        },
      }),
    html: (body: string, init?: ResponseInit) =>
      new Response(body, {
        status: 200,
        ...init,
        headers: {
          "content-type": "text/html; charset=utf-8",
          ...init?.headers,
        },
      }),
    noContent: () => new Response(null, { status: 204 }),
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
      allPending.add(promise);
      void promise
        .catch((error: unknown) => {
          app.logger.error("waitUntil task failed", {
            error: error instanceof Error ? error.message : String(error),
          });
        })
        .finally(() => {
          pending.delete(promise);
          allPending.delete(promise);
        });
    },
  };
  pendingByCtx.set(ctx, pending);
  return ctx;
}

/** Client address from proxy headers (`x-forwarded-for` first hop). */
export function clientIpOf(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded !== null && forwarded !== "")
    return forwarded.split(",")[0]!.trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

const pendingByCtx = new WeakMap<object, Set<Promise<unknown>>>();
/** Every pending waitUntil task across requests (for coordinated shutdown). */
const allPending = new Set<Promise<unknown>>();

/** Drain pending `waitUntil` tasks (tests + graceful shutdown). */
export async function drainWaitUntil(ctx: HttpContext): Promise<void> {
  const pending = pendingByCtx.get(ctx);
  if (pending === undefined) return;
  await Promise.allSettled(pending);
}

/** Drain every pending waitUntil task in the process (graceful shutdown). */
export async function drainAllWaitUntil(): Promise<void> {
  if (allPending.size === 0) return;
  await Promise.allSettled([...allPending]);
}
