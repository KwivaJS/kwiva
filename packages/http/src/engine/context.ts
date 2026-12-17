// Request context — ONE object per request with shared prototype methods and
// lazy request-derived fields. `cookies`, `headers`, `logger` and `response`
// parse/allocate on first access only; helpers live on a shared prototype, so
// a request allocates the context object and nothing else unless the route
// asks for it.

import type { AppContext, Logger, QueryValues } from "@kwivajs/core";

import type {
  HttpContext,
  HttpInput,
  RequestIpSource,
} from "../pipeline/context";
import {
  clientIpOf,
  cookiesOf,
  headersOf,
  trackWaitUntil,
} from "../pipeline/context";
import { headersOfCtx, stageHeader } from "../pipeline/headers";
import { stream, type StreamOptions, type StreamSetup } from "../stream";

/** Own fields backing the lazy accessors (absent until first use). */
interface LazyFields {
  _headers?: Record<string, string | undefined>;
  _cookies?: Record<string, string | undefined>;
  _logger?: Logger;
  _response?: Response;
  _header?: (name: string, value: string) => void;
  _setHeaders?: (headers: Record<string, string>) => void;
  _stream?: (setup: StreamSetup, options?: StreamOptions) => Response;
  _waitUntil?: (promise: Promise<unknown>) => void;
}

type ContextInstance = HttpContext & LazyFields;

export interface ContextInit {
  readonly request: Request;
  readonly app: AppContext;
  readonly params: Record<string, string>;
  readonly query: QueryValues;
  readonly body: unknown;
  readonly input: HttpInput;
  readonly store?: Record<string, unknown>;
  /** Wire bytes captured by the opt-in `rawBody()` seam. */
  readonly rawBody?: Uint8Array;
  /** Bun server (socket address + upgrade); absent for in-process handle. */
  readonly server?: RequestIpSource | null;
}

function requestIdOf(request: Request): string {
  return request.headers.get("x-request-id") ?? crypto.randomUUID();
}

const TEXT_INIT: ResponseInit = {
  headers: { "content-type": "text/plain; charset=utf-8" },
};
const HTML_INIT: ResponseInit = {
  headers: { "content-type": "text/html; charset=utf-8" },
};

/**
 * Shared prototype: methods and lazy accessors are defined once. Accessors
 * have setters that store an own property, so `next({ ...ctx, user })`
 * (Object.assign over the context) keeps working.
 */
const contextPrototype = {
  // Context-bound helpers are lazy getters: the closure is created on first
  // access, so a handler that never stages headers or streams allocates none.
  // Destructuring (`const { stream } = ctx`) still works because the getter
  // returns a plain function.
  get header(): (name: string, value: string) => void {
    const self = this as ContextInstance;
    return (self._header ??= (name, value) => {
      stageHeader(headersOfCtx(self), name, value);
    });
  },
  set header(value: (name: string, value: string) => void) {
    (this as ContextInstance)._header = value;
  },
  get setHeaders(): (headers: Record<string, string>) => void {
    const self = this as ContextInstance;
    return (self._setHeaders ??= (headers) => {
      const bag = headersOfCtx(self);
      for (const [name, value] of Object.entries(headers)) {
        stageHeader(bag, name, value);
      }
    });
  },
  set setHeaders(value: (headers: Record<string, string>) => void) {
    (this as ContextInstance)._setHeaders = value;
  },
  json(data: unknown, init?: ResponseInit): Response {
    return Response.json(data, init);
  },
  text(body: string, init?: ResponseInit): Response {
    if (init === undefined) return new Response(body, TEXT_INIT);
    return new Response(body, {
      status: 200,
      ...init,
      headers: { "content-type": "text/plain; charset=utf-8", ...init.headers },
    });
  },
  html(body: string, init?: ResponseInit): Response {
    if (init === undefined) return new Response(body, HTML_INIT);
    return new Response(body, {
      status: 200,
      ...init,
      headers: { "content-type": "text/html; charset=utf-8", ...init.headers },
    });
  },
  noContent(): Response {
    return new Response(null, { status: 204 });
  },
  redirect(path: string, status = 302): Response {
    return new Response(null, { status, headers: { location: path } });
  },
  get stream(): (setup: StreamSetup, options?: StreamOptions) => Response {
    const self = this as ContextInstance;
    return (self._stream ??= (setup, options) =>
      stream(setup, {
        ...options,
        lastEventId:
          self.request.headers.get("last-event-id") ?? options?.lastEventId,
      }));
  },
  set stream(value: (setup: StreamSetup, options?: StreamOptions) => Response) {
    (this as ContextInstance)._stream = value;
  },
  get waitUntil(): (promise: Promise<unknown>) => void {
    const self = this as ContextInstance;
    return (self._waitUntil ??= (promise) => {
      trackWaitUntil(self, promise, self.context.logger);
    });
  },
  set waitUntil(value: (promise: Promise<unknown>) => void) {
    (this as ContextInstance)._waitUntil = value;
  },
  get headers(): Record<string, string | undefined> {
    const self = this as ContextInstance;
    return (self._headers ??= headersOf(self.request));
  },
  set headers(value: Record<string, string | undefined>) {
    (this as ContextInstance)._headers = value;
  },
  get cookies(): Record<string, string | undefined> {
    const self = this as ContextInstance;
    return (self._cookies ??= cookiesOf(self.request));
  },
  set cookies(value: Record<string, string | undefined>) {
    (this as ContextInstance)._cookies = value;
  },
  get logger(): Logger {
    const self = this as ContextInstance;
    return (self._logger ??= self.context.logger.child({
      requestId: requestIdOf(self.request),
    }));
  },
  set logger(value: Logger) {
    (this as ContextInstance)._logger = value;
  },
  get response(): Response {
    const self = this as ContextInstance;
    return (self._response ??= new Response());
  },
  set response(value: Response) {
    (this as ContextInstance)._response = value;
  },
};

/**
 * Build the per-request context. Fields are assigned in a fixed order so every
 * context shares one hidden-class transition chain.
 */
export function createHttpContext(init: ContextInit): HttpContext {
  const ctx = Object.create(contextPrototype) as ContextInstance;
  ctx.request = init.request;
  ctx.params = init.params;
  ctx.query = init.query;
  ctx.body = init.body;
  ctx.input = init.input;
  ctx.store = init.store ?? {};
  ctx.bound = {};
  ctx.session = null;
  ctx.user = null;
  ctx.ip = clientIpOf(init.request, init.server ?? undefined);
  ctx.context = init.app;
  if (init.rawBody !== undefined) ctx.rawBody = init.rawBody;
  return ctx;
}

/** Split a raw URL string into pathname and search (no URL allocation). */
export function splitUrl(raw: string): { pathname: string; search: string } {
  const scheme = raw.indexOf("://");
  const start = scheme === -1 ? 0 : scheme + 3;
  const pathStart = raw.indexOf("/", start);
  const queryStart = raw.indexOf("?", start);
  const end = queryStart === -1 ? raw.length : queryStart;
  const pathname =
    pathStart === -1 || pathStart > end
      ? "/"
      : raw.slice(pathStart, end) || "/";
  return { pathname, search: queryStart === -1 ? "" : raw.slice(queryStart) };
}

/** Add one `key=value` pair to the query bag (repeated keys → array). */
function addPair(out: Record<string, string | string[]>, part: string): void {
  const eq = part.indexOf("=");
  const key = eq === -1 ? part : part.slice(0, eq);
  const value = eq === -1 ? "" : part.slice(eq + 1);
  const existing = out[key];
  if (existing === undefined) out[key] = value;
  else if (Array.isArray(existing)) existing.push(value);
  else out[key] = [existing, value];
}

/**
 * Fast parser for query strings with nothing to percent-decode (`%`) and no
 * `+`-as-space. `URLSearchParams` is only constructed when decoding is needed.
 */
function parsePlainQuery(search: string): QueryValues {
  const raw = search.charCodeAt(0) === 63 ? search.slice(1) : search;
  if (raw === "") return EMPTY_QUERY;
  const amp = raw.indexOf("&");
  if (amp === -1) {
    const eq = raw.indexOf("=");
    if (eq === -1) return { [raw]: "" };
    return { [raw.slice(0, eq)]: raw.slice(eq + 1) };
  }
  const out: Record<string, string | string[]> = {};
  let start = 0;
  while (start < raw.length) {
    let end = raw.indexOf("&", start);
    if (end === -1) end = raw.length;
    if (end > start) addPair(out, raw.slice(start, end));
    start = end + 1;
  }
  return out;
}

/** Parse a raw query string into the request `query` bag (repeated → array). */
export function queryOf(search: string): QueryValues {
  if (search === "" || search === "?") return EMPTY_QUERY;
  if (!search.includes("%") && !search.includes("+")) {
    return parsePlainQuery(search);
  }
  const out: Record<string, string | string[]> = {};
  const params = new URLSearchParams(search);
  for (const [key, value] of params) {
    const existing = out[key];
    if (existing === undefined) out[key] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else out[key] = [existing, value];
  }
  return out;
}

/** Shared empty query bag for requests without a query string. */
export const EMPTY_QUERY: Readonly<Record<string, string | string[]>> =
  Object.freeze({});
