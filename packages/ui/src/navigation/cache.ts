// URL-keyed route data cache (client runtime, engine-free).
//
// Native `Map` + timestamps only: no TanStack Query import (engine seal) and
// no `node:*`. `@kwivajs/client` may bridge this cache into its query client;
// until then it powers soft-visit freshness and hover prefetch de-duplication.

/** Default freshness window for a cached route (30s). */
export const DEFAULT_STALE_TIME = 30_000;

/** Default retention for a cached route before garbage collection (5m). */
export const DEFAULT_GC_TIME = 300_000;

/** Maximum number of URL entries kept in the tab; oldest go first. */
const MAX_ENTRIES = 100;

const NUL = String.fromCharCode(0);

interface CacheEntry {
  readonly data: unknown;
  readonly at: number;
  /** Retention window (ms); entries older than this are collected. */
  readonly gcTime: number;
}

/** Options for dependency-aware cache reads/writes. */
export interface RouteCacheOptions {
  /** Retention override (ms); defaults to `DEFAULT_GC_TIME`. */
  readonly gcTime?: number;
  /** Loader dependency fingerprint appended to the cache key. */
  readonly deps?: unknown;
}

/** Stable JSON fingerprint (object keys sorted recursively). */
function stableDeps(deps: unknown): string {
  if (Array.isArray(deps)) return `[${deps.map(stableDeps).join(",")}]`;
  if (deps !== null && typeof deps === "object") {
    const entries = Object.entries(deps as Record<string, unknown>).sort(
      (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)
    );
    return `{${entries.map(([key, value]) => `${JSON.stringify(key)}:${stableDeps(value)}`).join(",")}}`;
  }
  return JSON.stringify(deps) ?? "undefined";
}

const entries = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();

/** Auth identity that scopes cached route data (null = anonymous). */
let identity: string | null = null;

/** Stable identity string for a session payload (`userId:sessionId`). */
export function identityOf(session: unknown): string | null {
  if (typeof session !== "object" || session === null) return null;
  const record = session as Record<string, unknown>;
  const userId = record["userId"];
  const sessionId = record["id"];
  if (typeof userId !== "string") {
    return typeof sessionId === "string" ? sessionId : null;
  }
  return typeof sessionId === "string" ? `${userId}:${sessionId}` : userId;
}

/**
 * Normalize any app-relative/absolute URL to a canonical path + search
 * cache key (search entries sorted, so `?b=2&a=1` hits `?a=1&b=2`).
 * When `deps` (a page's `loaderDeps` fingerprint) is given, it replaces
 * the search portion of the key — the deps function owns which search
 * fields matter, so irrelevant search changes reuse the entry.
 */
export function routeCacheKey(url: string, deps?: unknown): string {
  const parsed = new URL(url, "http://localhost");
  if (deps !== undefined) {
    return `${parsed.pathname}${NUL}deps:${stableDeps(deps)}`;
  }
  const sorted = [...parsed.searchParams.entries()].sort((a, b) =>
    a[0] === b[0]
      ? a[1] < b[1]
        ? -1
        : a[1] > b[1]
          ? 1
          : 0
      : a[0] < b[0]
        ? -1
        : 1
  );
  const search = new URLSearchParams(sorted).toString();
  return search === "" ? parsed.pathname : `${parsed.pathname}?${search}`;
}

/** Drop entries past their retention window (opportunistic sweep on write). */
function sweepRouteCache(now: number): void {
  for (const [key, entry] of entries) {
    if (now - entry.at >= entry.gcTime) entries.delete(key);
  }
}

/** Bound the cache: `Map` preserves insertion order, so the oldest key goes. */
function trimRouteCache(): void {
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next();
    if (oldest.done === true) return;
    entries.delete(oldest.value);
  }
}

/** Mark an entry as recently used (delete + re-set moves it to the end). */
function touchRouteCache(key: string): void {
  const entry = entries.get(key);
  if (entry === undefined) return;
  entries.delete(key);
  entries.set(key, entry);
}

/**
 * Scope cached route data to an auth identity. Changing identity clears every
 * entry and in-flight load, so a page cached for one user can never render for
 * the next after login/logout. Keys also embed the identity, so a load started
 * under the old identity writes into the old scope instead of the new one.
 */
export function scopeRouteCache(next: string | null | undefined): void {
  const normalized = next ?? null;
  if (normalized === identity) return;
  identity = normalized;
  entries.clear();
  inFlight.clear();
}

function cacheKey(url: string, deps?: unknown): string {
  return `${identity ?? ""}${NUL}${routeCacheKey(url, deps)}`;
}

/** Fresh cached data, or `undefined` for a miss/expired/collected entry. */
export function readRouteCache(
  url: string,
  staleTime: number = DEFAULT_STALE_TIME,
  now: number = Date.now(),
  deps?: unknown
): CacheEntry | undefined {
  const key = cacheKey(url, deps);
  const entry = entries.get(key);
  if (entry === undefined) return undefined;
  if (now - entry.at >= staleTime || now - entry.at >= entry.gcTime) {
    entries.delete(key);
    return undefined;
  }
  touchRouteCache(key);
  return entry;
}

/** Store (or refresh) data for a URL under its retention window. */
export function writeRouteCache(
  url: string,
  data: unknown,
  options?: RouteCacheOptions
): void {
  const now = Date.now();
  sweepRouteCache(now);
  entries.set(cacheKey(url, options?.deps), {
    data,
    at: now,
    gcTime: options?.gcTime ?? DEFAULT_GC_TIME,
  });
  trimRouteCache();
}

/**
 * Run a loader at most once per URL while it is in flight. Rejections and
 * aborts are removed from the map so a later visit can retry.
 */
export function dedupeRouteFetch<T>(
  url: string,
  loader: () => Promise<T>,
  options?: RouteCacheOptions
): Promise<T> {
  const key = cacheKey(url, options?.deps);
  const pending = inFlight.get(key);
  if (pending !== undefined) return pending as Promise<T>;
  let started: Promise<T>;
  try {
    started = Promise.resolve(loader());
  } catch (error: unknown) {
    started = Promise.reject(error);
  }
  const task = started
    .then((data) => {
      // Write under the key captured at call time: if the auth identity
      // changed mid-flight, the result stays in the old scope.
      const now = Date.now();
      sweepRouteCache(now);
      entries.set(key, {
        data,
        at: now,
        gcTime: options?.gcTime ?? DEFAULT_GC_TIME,
      });
      trimRouteCache();
      return data;
    })
    .finally(() => {
      if (inFlight.get(key) === task) inFlight.delete(key);
    });
  inFlight.set(key, task);
  return task;
}

/** Invalidate one URL (optionally one deps partition), or the whole cache. */
export function invalidateRoute(url?: string, deps?: unknown): void {
  if (url === undefined) {
    entries.clear();
    inFlight.clear();
    return;
  }
  const key = cacheKey(url, deps);
  entries.delete(key);
  inFlight.delete(key);
}
