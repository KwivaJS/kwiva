// URL-keyed route data cache (client runtime, engine-free).
//
// Native `Map` + timestamps only: no TanStack Query import (engine seal) and
// no `node:*`. `@kwiva/client` may bridge this cache into its query client;
// until then it powers soft-visit freshness and hover prefetch de-duplication.

/** Default freshness window for a cached route (30s). */
export const DEFAULT_STALE_TIME = 30_000;

interface CacheEntry {
  readonly data: unknown;
  readonly at: number;
}

const entries = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();

/** Normalize any app-relative/absolute URL to a path + search cache key. */
export function routeCacheKey(url: string): string {
  const parsed = new URL(url, "http://localhost");
  return `${parsed.pathname}${parsed.search}`;
}

/** Fresh cached data, or `undefined` for a miss/expired entry. */
export function readRouteCache(
  url: string,
  staleTime: number = DEFAULT_STALE_TIME,
  now: number = Date.now()
): CacheEntry | undefined {
  const entry = entries.get(routeCacheKey(url));
  if (entry === undefined) return undefined;
  if (now - entry.at >= staleTime) {
    entries.delete(routeCacheKey(url));
    return undefined;
  }
  return entry;
}

/** Store (or refresh) data for a URL. */
export function writeRouteCache(url: string, data: unknown): void {
  entries.set(routeCacheKey(url), { data, at: Date.now() });
}

/**
 * Run a loader at most once per URL while it is in flight. Rejections and
 * aborts are removed from the map so a later visit can retry.
 */
export function dedupeRouteFetch<T>(
  url: string,
  loader: () => Promise<T>
): Promise<T> {
  const key = routeCacheKey(url);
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
      writeRouteCache(url, data);
      return data;
    })
    .finally(() => {
      if (inFlight.get(key) === task) inFlight.delete(key);
    });
  inFlight.set(key, task);
  return task;
}

/** Invalidate one URL, or the entire cache when no URL is given. */
export function invalidateRoute(url?: string): void {
  if (url === undefined) {
    entries.clear();
    return;
  }
  const key = routeCacheKey(url);
  entries.delete(key);
  inFlight.delete(key);
}
