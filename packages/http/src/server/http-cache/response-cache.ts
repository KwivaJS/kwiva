// HTTP response cache over the core `Cache` facade (ADR-0019).
//
// `cachedHandler` wraps a route handler with the cache phase that runs right
// before it: key lookup, fresh/stale replay, 304 revalidation, SWR refresh
// through `ctx.waitUntil`, in-flight dedupe and tagged storage. Entries are
// stored with `route:<path>` plus the rule's tags, so `invalidateTags` (or
// `invalidateRoute`) purges them across processes; tenant scope prefixes keys
// and tag indexes through the facade itself.

import { getCache } from "@kwivajs/core";

import type { HttpContext } from "../../pipeline/context";
import { inflightKey, responseCacheKey, routeTag } from "./key";
import {
  resolveCacheRule,
  type CacheRule,
  type ResolvedCacheRule,
} from "./options";
import {
  isCacheableEntry,
  isStoredResponse,
  responseFromEntry,
  responseFromStored,
  toStoredResponse,
  type StoredResponse,
} from "./stored-response";

/** A handler whose result can be cached (Response or plain value). */
export type CacheableHandler = (ctx: HttpContext) => unknown;

/** Per-handler cache options: the rule plus an optional key override. */
export interface CachedHandlerOptions extends CacheRule {
  /** Override the default `method:path:query` key (tenant scope still applies). */
  key?: (ctx: HttpContext) => string;
}

/** One in-flight computation per tenant-qualified key (stampede guard). */
const inflight = new Map<string, Promise<StoredResponse>>();

/** Clear the in-flight map (tests). */
export function resetResponseCache(): void {
  inflight.clear();
}

/** Purge every cached response stored for a route path. */
export async function invalidateRoute(pathname: string): Promise<number> {
  return getCache().invalidateTags([routeTag(pathname)]);
}

/** Plain handler values become the same wire shapes the engine produces. */
function toCacheResponse(value: unknown): Response {
  if (value instanceof Response) return value;
  if (value === undefined || value === null) return new Response(null);
  if (typeof value === "string") return new Response(value);
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return new Response(String(value));
  }
  if (value instanceof Blob) return new Response(value);
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    return new Response(value as BodyInit);
  }
  return Response.json(value);
}

async function readStored(key: string): Promise<StoredResponse | undefined> {
  const value = await getCache().get(key);
  return isStoredResponse(value) ? value : undefined;
}

async function writeStored(
  key: string,
  entry: StoredResponse,
  rule: ResolvedCacheRule,
  pathname: string
): Promise<void> {
  const ttlSeconds = rule.maxAge + (rule.swr ? rule.staleMaxAge : 0);
  if (ttlSeconds <= 0) return;
  await getCache().set(key, entry, {
    ttl: ttlSeconds * 1000,
    tags: [routeTag(pathname), ...rule.tags],
  });
}

/** Run the handler once and persist its response when the entry qualifies. */
async function produce(
  ctx: HttpContext,
  handler: CacheableHandler,
  key: string,
  rule: ResolvedCacheRule
): Promise<StoredResponse> {
  const response = toCacheResponse(await handler(ctx));
  const freshUntil = Date.now() + rule.maxAge * 1000;
  const entry = await toStoredResponse(response, freshUntil);
  if (isCacheableEntry(entry)) {
    await writeStored(key, entry, rule, new URL(ctx.request.url).pathname);
  }
  return entry;
}

/** Refresh a stale entry in the background, sharing the in-flight slot. */
function scheduleRefresh(
  ctx: HttpContext,
  flight: string,
  key: string,
  handler: CacheableHandler,
  rule: ResolvedCacheRule
): void {
  if (inflight.has(flight)) return;
  const refresh = produce(ctx, handler, key, rule).then(
    (entry) => {
      inflight.delete(flight);
      return entry;
    },
    (error: unknown) => {
      inflight.delete(flight);
      throw error;
    }
  );
  inflight.set(flight, refresh);
  // `waitUntil` also logs a rejected refresh; the stale response already went out.
  ctx.waitUntil(refresh);
}

/** Requests that must never touch the cache unless the rule allowlists them. */
function bypassesCache(request: Request, rule: ResolvedCacheRule): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return true;
  if (!rule.allowAuthorization && request.headers.has("authorization")) {
    return true;
  }
  if (!rule.allowCookies && request.headers.has("cookie")) return true;
  // Event streams never complete; buffering one would hang the response.
  const accept = request.headers.get("accept");
  if (accept !== null && accept.includes("text/event-stream")) return true;
  const cacheControl = request.headers.get("cache-control");
  return (
    cacheControl !== null && /(?:^|,)\s*no-store\s*(?:,|$)/i.test(cacheControl)
  );
}

/** Copy a response with one extra header (keeps the original untouched). */
function withHeader(response: Response, name: string, value: string): Response {
  const headers = new Headers(response.headers);
  headers.set(name, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Wrap a handler with the response cache.
 *
 * Only `GET`/`HEAD` responses are considered, and requests carrying
 * `Authorization` or `Cookie` bypass the cache unless the rule allows them
 * (their credential is then hashed into the key). A fresh entry replays
 * without running the handler; a stale entry replays under SWR while the
 * handler refreshes it through `ctx.waitUntil`.
 */
export function cachedHandler(
  handler: CacheableHandler,
  options: CachedHandlerOptions = {}
): (ctx: HttpContext) => Promise<Response> {
  const rule = resolveCacheRule(options);
  return async (ctx: HttpContext): Promise<Response> => {
    const request = ctx.request;
    if (bypassesCache(request, rule)) {
      const response = toCacheResponse(await handler(ctx));
      return rule.cacheStatusHeader === false
        ? response
        : withHeader(response, rule.cacheStatusHeader, "BYPASS");
    }
    const key = options.key?.(ctx) ?? responseCacheKey(request, rule);
    const flight = inflightKey(key);
    const pending = inflight.get(flight);
    if (pending !== undefined) {
      return responseFromStored(await pending, rule, request, "HIT");
    }
    const entry = await readStored(key);
    if (entry !== undefined) {
      if (entry.freshUntil > Date.now()) {
        return responseFromStored(entry, rule, request, "HIT");
      }
      if (rule.swr) {
        scheduleRefresh(ctx, flight, key, handler, rule);
        return responseFromStored(entry, rule, request, "STALE");
      }
    }
    // Check-then-set with no await between: one leader per key per tenant.
    const raced = inflight.get(flight);
    if (raced !== undefined) {
      return responseFromStored(await raced, rule, request, "HIT");
    }
    const task = produce(ctx, handler, key, rule);
    inflight.set(flight, task);
    try {
      return responseFromEntry(await task, rule, request);
    } finally {
      inflight.delete(flight);
    }
  };
}
