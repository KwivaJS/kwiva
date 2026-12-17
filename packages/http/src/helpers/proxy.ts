// Proxy helpers (W7-04): forward an incoming request to an upstream URL, or
// dispatch a root-relative target ("/...") through an in-process fetch.
//
// Headers are filtered per hop: RFC 7230 hop-by-hop names never cross a hop,
// and credentials/origin headers (authorization, cookie, host) are dropped
// unless explicitly forwarded. Response headers get the same hop-by-hop
// treatment so the relayed Response stays valid for the next hop.

import { KwivaError } from "@kwivajs/core";

import type { HttpContext } from "../pipeline/context";

export interface ProxyOptions {
  /** Extra request headers applied after filtering (may re-add credentials). */
  headers?: Record<string, string>;
  /**
   * Headers kept even though they are dropped by default (`host`, `cookie`,
   * `authorization`). Hop-by-hop headers are never forwarded.
   */
  forwardHeaders?: string[];
  /**
   * Fetch implementation: required to dispatch internal targets, and used
   * instead of the global fetch for external ones (tests, in-process).
   */
  fetch?: (request: Request) => Promise<Response>;
}

/** Connection-scoped headers that must not cross a hop (RFC 7230 §6.1). */
const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

/** Origin and credential headers dropped unless explicitly forwarded. */
const DROPPED_BY_DEFAULT = new Set(["authorization", "cookie", "host"]);

/** Statuses whose Response must not carry a body. */
const NULL_BODY_STATUS = new Set([204, 205, 304]);

/**
 * Copy request headers into a forwardable set: hop-by-hop headers always go,
 * `host`/`cookie`/`authorization` go unless named in `forward`.
 */
export function getProxyRequestHeaders(
  headers: Headers,
  options: { forward?: string[] } = {}
): Headers {
  const forward = new Set(
    (options.forward ?? []).map((name) => name.toLowerCase())
  );
  const out = new Headers();
  headers.forEach((value, name) => {
    const key = name.toLowerCase();
    if (HOP_BY_HOP.has(key)) return;
    if (DROPPED_BY_DEFAULT.has(key) && !forward.has(key)) return;
    out.append(key, value);
  });
  return out;
}

/** Join two URL paths without doubling the slash at the seam. */
function joinPaths(base: string, path: string): string {
  const left = base.replace(/\/+$/, "");
  const right = path.replace(/^\/+/, "");
  if (right === "") return left === "" ? "/" : left;
  return left === "" ? `/${right}` : `${left}/${right}`;
}

/** Merge two query strings (either may be empty or prefixed with "?"). */
function mergeSearch(base: string, incoming: string): string {
  const parts = [base.replace(/^\?/, ""), incoming.replace(/^\?/, "")].filter(
    (part) => part !== ""
  );
  return parts.length === 0 ? "" : `?${parts.join("&")}`;
}

/**
 * Resolve the upstream URL: target origin/base plus the incoming pathname and
 * query. Internal targets keep the incoming origin so the dispatched Request
 * is absolute. A query on the target is preserved and merged.
 */
function resolveTarget(target: string, request: Request): string {
  const incoming = new URL(request.url);
  if (target.startsWith("/")) {
    const clean = target.split("#")[0] ?? "/";
    const query = clean.indexOf("?");
    const path = query === -1 ? clean : clean.slice(0, query);
    const search = query === -1 ? "" : clean.slice(query);
    const joined = `${joinPaths(path, incoming.pathname)}${mergeSearch(
      search,
      incoming.search
    )}`;
    return `${incoming.origin}${joined}`;
  }
  const url = new URL(target);
  url.pathname = joinPaths(url.pathname, incoming.pathname);
  url.search = mergeSearch(url.search, incoming.search);
  url.hash = "";
  return url.toString();
}

/** `RequestInit` with the streaming-body option Node's fetch requires. */
type RequestInitWithDuplex = RequestInit & { duplex?: "half" };

function isBodyInit(value: unknown): value is BodyInit {
  return (
    typeof value === "string" ||
    value instanceof Uint8Array ||
    value instanceof ArrayBuffer ||
    value instanceof Blob ||
    value instanceof FormData ||
    value instanceof URLSearchParams ||
    value instanceof ReadableStream
  );
}

/** Build the outgoing Request; bodies are skipped for GET/HEAD. */
function buildRequest(
  url: string,
  method: string,
  headers: Headers,
  body: BodyInit | undefined
): Request {
  const init: RequestInitWithDuplex = { method, headers, redirect: "manual" };
  if (body !== undefined && method !== "GET" && method !== "HEAD") {
    init.body = body;
    if (body instanceof ReadableStream) init.duplex = "half";
  }
  return new Request(url, init);
}

function applyExtraHeaders(
  headers: Headers,
  extra: Record<string, string> | undefined
): void {
  if (extra === undefined) return;
  for (const [name, value] of Object.entries(extra)) headers.set(name, value);
}

/** Pick the fetch to use; internal targets have no global fallback. */
function fetchFor(
  target: string,
  options: ProxyOptions
): (request: Request) => Promise<Response> {
  if (options.fetch !== undefined) return options.fetch;
  if (target.startsWith("/")) {
    throw new KwivaError(
      "INTERNAL",
      `proxy() cannot dispatch the internal target "${target}" without options.fetch`
    );
  }
  return (request) => fetch(request);
}

/** Relay a Response minus hop-by-hop headers (null-body statuses stay null). */
function relay(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const name of HOP_BY_HOP) headers.delete(name);
  return new Response(
    NULL_BODY_STATUS.has(response.status) ? null : response.body,
    {
      status: response.status,
      statusText: response.statusText,
      headers,
    }
  );
}

/**
 * Proxy a raw Request to `target`, preserving method and streamed body.
 * A target starting with "/" is dispatched through `options.fetch`.
 */
export async function proxy(
  request: Request,
  target: string,
  options: ProxyOptions = {}
): Promise<Response> {
  const fetchImpl = fetchFor(target, options);
  const headers = getProxyRequestHeaders(request.headers, {
    forward: options.forwardHeaders,
  });
  applyExtraHeaders(headers, options.headers);
  const outgoing = buildRequest(
    resolveTarget(target, request),
    request.method,
    headers,
    request.body ?? undefined
  );
  return relay(await fetchImpl(outgoing));
}

/**
 * The body to forward: a non-stream `ctx.request.body` wins (an in-process
 * ctx), otherwise the parsed `ctx.body` — the pipeline already consumed the
 * request stream by the time a handler sees `ctx`.
 */
function bodyOf(ctx: HttpContext): unknown {
  const raw: unknown = ctx.request.body;
  if (raw !== null && !(raw instanceof ReadableStream)) return raw;
  return ctx.body;
}

/** Normalize an unknown body into a BodyInit (objects become JSON). */
function serializeBody(value: unknown): { body?: BodyInit; json: boolean } {
  if (value === undefined || value === null) return { json: false };
  if (isBodyInit(value)) return { body: value, json: false };
  const text = JSON.stringify(value);
  return text === undefined ? { json: false } : { body: text, json: true };
}

/**
 * Proxy the current context's request: forwards method, body and filtered
 * headers, and relays status, headers (minus hop-by-hop) and body.
 */
export async function proxyRequest(
  ctx: HttpContext,
  target: string,
  options: ProxyOptions = {}
): Promise<Response> {
  const fetchImpl = fetchFor(target, options);
  const headers = getProxyRequestHeaders(ctx.request.headers, {
    forward: options.forwardHeaders,
  });
  applyExtraHeaders(headers, options.headers);
  const { body, json } = serializeBody(bodyOf(ctx));
  if (body !== undefined) {
    // The forwarded body may be re-serialized; let fetch compute the length.
    headers.delete("content-length");
    if (json && !headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
  }
  const outgoing = buildRequest(
    resolveTarget(target, ctx.request),
    ctx.request.method,
    headers,
    body
  );
  return relay(await fetchImpl(outgoing));
}
