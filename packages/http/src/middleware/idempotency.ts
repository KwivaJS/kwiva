// Idempotency-Key middleware (W4-03, ADR-0145).
//
// One stored record per actor + method + route + key:
//
//   { state, status, headers, body, fingerprint, expiresAt }
//
// A matching fingerprint replays the stored response; a different one is 422;
// a pending record is 409 while another request owns the work. Ownership is a
// `cache.lock()` lease (ADR-0019) so concurrent duplicates cannot both run the
// handler. Only replayable responses are stored (no streams, no Set-Cookie);
// after hooks persist the response because the middleware pre-pass cannot see
// it. Jobs already dedupe through `defineJob({ unique })`; no jobs API is
// added here.

import {
  getCache,
  KwivaError,
  type Cache,
  type LockHandle,
} from "@kwivajs/core";

import type { HttpContext } from "../pipeline/context";
import { defineMiddleware, type Middleware } from "./define-middleware";
import { sha256Hex } from "./signature";

/** Default record lifetime (24 hours). */
export const DEFAULT_IDEMPOTENCY_TTL = 24 * 60 * 60 * 1000;
/** Default in-flight lease (30 seconds). */
export const DEFAULT_IDEMPOTENCY_LOCK_TTL = 30_000;
/** Default request header. */
export const IDEMPOTENCY_HEADER = "idempotency-key";

type EntryState = "pending" | "complete";

interface StoredEntry {
  state: EntryState;
  status: number;
  headers: Record<string, string>;
  body: string;
  fingerprint: string;
  expiresAt: number;
}

interface Marker {
  cache: Cache;
  entryKey: string;
  handle: LockHandle;
  fingerprint: string;
  ttl: number;
}

const MARKER = Symbol.for("kwiva.idempotency");

export interface IdempotencyOptions {
  /** Record lifetime in ms (default 24h). */
  ttl?: number;
  /** In-flight lease in ms (default 30s). */
  lockTtl?: number;
  /** Lock wait in ms before answering 409 (default 0). */
  waitMs?: number;
  /** Header carrying the key (default `idempotency-key`). */
  header?: string;
  /** Methods that participate (default POST/PUT/PATCH/DELETE). */
  methods?: ReadonlyArray<string>;
  /** Cache store; defaults to the process cache. */
  cache?: Cache;
  /** Actor scope (default: the authenticated user id or `anonymous`). */
  scope?: (ctx: HttpContext) => string;
  /** Request fingerprint (default: SHA-256 of method + path + body). */
  fingerprint?: (ctx: HttpContext) => string | Promise<string>;
  /** Header set on replayed responses (default `idempotency-replayed`). */
  replayHeader?: string;
}

function isEntry(value: unknown): value is StoredEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<StoredEntry>;
  return (
    (entry.state === "pending" || entry.state === "complete") &&
    typeof entry.status === "number" &&
    typeof entry.body === "string" &&
    typeof entry.fingerprint === "string" &&
    typeof entry.expiresAt === "number"
  );
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, entry]) => [key, canonical(entry)])
  );
}

function bodyText(body: unknown): string {
  if (body === undefined) return "";
  if (typeof body === "string") return body;
  try {
    return JSON.stringify(canonical(body));
  } catch {
    return String(body);
  }
}

async function fingerprintOf(
  ctx: HttpContext,
  options: IdempotencyOptions
): Promise<string> {
  if (options.fingerprint !== undefined) return options.fingerprint(ctx);
  const pathname = new URL(ctx.request.url).pathname;
  return sha256Hex(
    `${ctx.request.method.toUpperCase()}\n${pathname}\n${bodyText(ctx.body)}`
  );
}

async function scopeOf(
  ctx: HttpContext,
  options: IdempotencyOptions
): Promise<string> {
  const actor = options.scope?.(ctx) ?? ctx.user?.id ?? "anonymous";
  const pathname = new URL(ctx.request.url).pathname;
  return sha256Hex(
    `${actor}\n${ctx.request.method.toUpperCase()}\n${pathname}`
  );
}

async function readEntry(
  cache: Cache,
  entryKey: string
): Promise<StoredEntry | undefined> {
  const value = await cache.get(entryKey);
  if (!isEntry(value)) return undefined;
  if (value.expiresAt <= Date.now()) {
    await cache.delete(entryKey);
    return undefined;
  }
  return value;
}

function fingerprintMismatch(): KwivaError {
  return new KwivaError(
    "VALIDATION",
    "Idempotency-Key was reused with a different request"
  );
}

function inFlight(): KwivaError {
  return new KwivaError(
    "CONFLICT",
    "A request with this Idempotency-Key is already in flight"
  );
}

function replay(entry: StoredEntry, options: IdempotencyOptions): Response {
  const headers = new Headers(entry.headers);
  headers.set(options.replayHeader ?? "idempotency-replayed", "true");
  if (entry.status === 204 || entry.status === 304) {
    return new Response(null, { status: entry.status, headers });
  }
  return new Response(entry.body, { status: entry.status, headers });
}

function settle(
  entry: StoredEntry,
  fingerprint: string,
  options: IdempotencyOptions
): Response {
  if (entry.fingerprint !== fingerprint) throw fingerprintMismatch();
  if (entry.state === "pending") throw inFlight();
  return replay(entry, options);
}

/** Replay / conflict checks plus lock acquisition; returns a response to stop. */
async function begin(
  ctx: HttpContext,
  options: IdempotencyOptions,
  cache: Cache
): Promise<Response | undefined> {
  const rawKey =
    ctx.headers[(options.header ?? IDEMPOTENCY_HEADER).toLowerCase()];
  if (rawKey === undefined || rawKey === "") return undefined;
  const fingerprint = await fingerprintOf(ctx, options);
  const entryKey = `idempotency:${await scopeOf(ctx, options)}:${encodeURIComponent(rawKey)}`;

  const existing = await readEntry(cache, entryKey);
  if (existing !== undefined) return settle(existing, fingerprint, options);

  const lockTtl = options.lockTtl ?? DEFAULT_IDEMPOTENCY_LOCK_TTL;
  const handle = await cache
    .lock(entryKey, { ttl: lockTtl })
    .acquire(options.waitMs ?? 0);
  if (handle === undefined) {
    const raced = await readEntry(cache, entryKey);
    if (raced !== undefined) return settle(raced, fingerprint, options);
    throw inFlight();
  }

  const raced = await readEntry(cache, entryKey);
  if (raced !== undefined && raced.fingerprint !== fingerprint) {
    await handle.release();
    throw fingerprintMismatch();
  }
  if (raced !== undefined && raced.state === "complete") {
    await handle.release();
    return replay(raced, options);
  }

  const ttl = options.ttl ?? DEFAULT_IDEMPOTENCY_TTL;
  try {
    await cache.set(
      entryKey,
      {
        state: "pending",
        status: 0,
        headers: {},
        body: "",
        fingerprint,
        expiresAt: Date.now() + ttl,
      } satisfies StoredEntry,
      { ttl: lockTtl }
    );
  } catch (error) {
    await handle.release().catch(() => undefined);
    throw error;
  }
  (ctx.store as Record<symbol, unknown>)[MARKER] = {
    cache,
    entryKey,
    handle,
    fingerprint,
    ttl,
  } satisfies Marker;
  return undefined;
}

function replayable(response: Response): boolean {
  if (response.status >= 500) return false;
  if (response.headers.has("set-cookie")) return false;
  // Encoded or binary bodies cannot be replayed from a stored string.
  if (response.headers.has("content-encoding")) return false;
  const type = (response.headers.get("content-type") ?? "").toLowerCase();
  if (type.includes("text/event-stream")) return false;
  if (
    type !== "" &&
    !type.startsWith("text/") &&
    !type.startsWith("application/json") &&
    !type.startsWith("application/xml") &&
    !type.startsWith("application/problem+json")
  ) {
    return false;
  }
  return true;
}

/** Persist the final response (after hook) and always release the lease. */
async function finish(ctx: HttpContext): Promise<void> {
  const store = ctx.store as Record<symbol, unknown>;
  const marker = store[MARKER] as Marker | undefined;
  if (marker === undefined) return;
  delete store[MARKER];
  try {
    const response = ctx.response;
    if (!replayable(response)) {
      await marker.cache.delete(marker.entryKey);
      return;
    }
    const body =
      response.status === 204 || response.status === 304
        ? ""
        : await response.clone().text();
    const headers: Record<string, string> = {};
    response.headers.forEach((value, name) => {
      if (name === "content-length" || name === "transfer-encoding") return;
      headers[name] = value;
    });
    await marker.cache.set(
      marker.entryKey,
      {
        state: "complete",
        status: response.status,
        headers,
        body,
        fingerprint: marker.fingerprint,
        expiresAt: Date.now() + marker.ttl,
      } satisfies StoredEntry,
      { ttl: marker.ttl }
    );
  } catch (error) {
    // The handler already produced a response: never turn a storage failure
    // into a 500. Drop the pending record so a retry can run normally.
    await marker.cache.delete(marker.entryKey).catch(() => undefined);
    ctx.logger.error("idempotency response could not be stored", { error });
  } finally {
    await marker.handle.release().catch(() => undefined);
  }
}

/**
 * Define the idempotency middleware. Routes must be able to run an after
 * hook: the middleware carries one and the engine appends it to the route.
 */
export function idempotency(options: IdempotencyOptions = {}): Middleware {
  const methods = new Set(
    (options.methods ?? ["POST", "PUT", "PATCH", "DELETE"]).map((method) =>
      method.toUpperCase()
    )
  );
  const middleware = defineMiddleware(async (ctx, next) => {
    if (!methods.has(ctx.request.method.toUpperCase())) return next();
    const cache = options.cache ?? getCache();
    const replayed = await begin(ctx, options, cache);
    if (replayed !== undefined) return replayed;
    return next();
  });
  middleware.after = (ctx) => finish(ctx);
  return middleware;
}
