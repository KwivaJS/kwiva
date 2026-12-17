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
} from "@kwivajs/core";

import { trackWaitUntil } from "./wait-until";

import { stream, type StreamOptions, type StreamSetup } from "../stream";
import type { ContractRawInput } from "../controller/define-contract";
import { clientIpOf, type RequestIpSource } from "./client-ip";

export { clientIpOf };
export type { RequestIpSource };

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
  requestId?: string;
  /** Resolved API version assigned by `apiVersioning()` (read `apiVersion(ctx)`). */
  apiVersion?: string;
  /** Wire bytes captured by the opt-in `rawBody()` seam (read `rawBodyOf(ctx)`). */
  rawBody?: Uint8Array;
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

export { applyHeaders, hasHeaders } from "./headers";
import { headersOfCtx, stageHeader } from "./headers";

/** Read the per-request Kwiva ctx stashed on the engine context. */
export function tryGetKwiva(engineCtx: object): HttpContext | undefined {
  return (engineCtx as Record<symbol, unknown>)[KWIVA] as
    HttpContext | undefined;
}

export function getKwiva(engineCtx: object): HttpContext {
  const existing = tryGetKwiva(engineCtx);
  if (existing === undefined)
    throw new Error("Kwiva context not initialized for this request");
  return existing;
}

/** Stash the Kwiva ctx on the engine context for later phases. */
export function stashKwiva(engineCtx: object, ctx: HttpContext): void {
  (engineCtx as Record<symbol, unknown>)[KWIVA] = ctx;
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
    if (key === "") continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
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

export interface EngineContextLike {
  request?: Request;
  params?: Record<string, string | undefined>;
  query?: QueryValues;
  body?: unknown;
  store?: Record<string, unknown>;
  server?: RequestIpSource | null;
}

export interface EngineContextSource {
  request?: Request;
  params?: Record<string, string | undefined>;
  query?: QueryValues;
  body?: unknown;
  store?: Record<string, unknown>;
  server?: RequestIpSource | null;
}

/** Keep defined params only (drop `undefined` from the engine record). */
export function paramsOf(
  params: Record<string, string | undefined> | undefined
): Record<string, string> {
  const out: Record<string, string> = {};
  if (params === undefined || params === null) return out;
  // for-in avoids the intermediate entry array Object.entries allocates;
  // hasOwn keeps the own-property semantics (inherited keys are not params).
  for (const key in params) {
    if (!Object.hasOwn(params, key)) continue;
    const value = params[key];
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
  // Valibot: `.entries`; Zod: `.shape` (getter or object); plain section
  // objects `{ query, params, body }` (framework-generated REST schemas).
  const entries =
    (record["entries"] as Record<string, unknown> | undefined) ??
    (typeof record["shape"] === "function"
      ? ((record as { shape(): unknown }).shape() as Record<string, unknown>)
      : (record["shape"] as Record<string, unknown> | undefined)) ??
    (SECTION_KEYS.some((key) => key in record) ? record : undefined);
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
  engineCtx: object
): Required<
  Pick<
    EngineContextSource,
    "request" | "params" | "query" | "body" | "store" | "server"
  >
> {
  const raw = engineCtx as unknown as Partial<EngineContextSource>;
  return {
    request: raw.request ?? new Request("http://localhost"),
    params: raw.params ?? {},
    query: raw.query ?? {},
    body: raw.body,
    store: raw.store ?? {},
    server: raw.server ?? null,
  };
}

/** Build the Kwiva ctx from an engine route context + validated input. */
export function buildCtx(
  source: EngineContextLike,
  app: AppContext,
  input: HttpInput
): HttpContext {
  const request = source.request ?? new Request("http://localhost");
  const base = createContext(request, app);
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(source.params ?? {})) {
    if (value !== undefined) params[key] = value;
  }
  const ctx: HttpContext = {
    ...base,
    params,
    query: source.query ?? {},
    body: source.body,
    input,
    headers: headersOf(request),
    cookies: cookiesOf(request),
    session: null,
    user: null,
    bound: {},
    ip: clientIpOf(request, source.server),
    store: (source.store ?? {}) as Record<string, unknown>,
    header: (name: string, value: string) => {
      stageHeader(headersOfCtx(ctx), name, value);
    },
    setHeaders: (headers: Record<string, string>) => {
      const bag = headersOfCtx(ctx);
      for (const [name, value] of Object.entries(headers))
        stageHeader(bag, name, value);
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
      trackWaitUntil(ctx, promise, app.logger);
    },
  };
  return ctx;
}

export {
  drainAllWaitUntil,
  drainWaitUntil,
  trackWaitUntil,
} from "./wait-until";
