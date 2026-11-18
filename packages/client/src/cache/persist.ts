// Query-cache persistence — survive reloads without a service worker (M4,
// R2b Wave 3).
//
// Snapshots are dehydrated TanStack state stored under one key; hydration
// respects `maxAge` (stale snapshots are dropped). Writes are throttled so a
// burst of mutations produces one write.

import {
  dehydrate,
  hydrate,
  type DehydratedState,
  type QueryClient,
} from "@tanstack/react-query";

import { getQueryClient } from "../hooks/query-client";

/** Minimal storage surface (`localStorage` satisfies it). */
export interface CacheStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PersistCacheOptions {
  /** Storage (default `globalThis.localStorage` when available). */
  readonly storage?: CacheStorage;
  /** Storage key (default `kwiva-cache`). */
  readonly key?: string;
  /** Drop snapshots older than this (default 24 hours). */
  readonly maxAge?: number;
  /** Coalesce writes (default 500ms). */
  readonly throttleMs?: number;
  /** Clock seam (tests). */
  readonly now?: () => number;
  /** Target client (default: the browser singleton). */
  readonly client?: QueryClient;
}

interface PersistedSnapshot {
  readonly savedAt: number;
  readonly state: DehydratedState;
}

function defaultStorage(): CacheStorage | undefined {
  return (globalThis as { localStorage?: CacheStorage }).localStorage;
}

function resolve(options: PersistCacheOptions): {
  storage: CacheStorage;
  key: string;
} {
  const storage = options.storage ?? defaultStorage();
  if (storage === undefined) {
    throw new Error("cache persistence: no storage available (pass `storage`)");
  }
  return { storage, key: options.key ?? "kwiva-cache" };
}

/**
 * Restore the cache, then persist subsequent changes. Returns a disposer
 * that unsubscribes (the persisted snapshot is kept).
 */
export function enableCachePersistence(
  options: PersistCacheOptions = {}
): () => void {
  const { storage, key } = resolve(options);
  const maxAge = options.maxAge ?? 24 * 60 * 60 * 1_000;
  const throttle = options.throttleMs ?? 500;
  const clock = options.now ?? Date.now;
  const client = options.client ?? getQueryClient();

  const raw = storage.getItem(key);
  if (raw !== null && raw !== "") {
    try {
      const parsed = JSON.parse(raw) as PersistedSnapshot;
      if (
        typeof parsed.savedAt === "number" &&
        clock() - parsed.savedAt <= maxAge
      ) {
        hydrate(client, parsed.state);
      } else {
        storage.removeItem(key);
      }
    } catch {
      storage.removeItem(key);
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const write = (): void => {
    timer = undefined;
    if (disposed) return;
    const snapshot: PersistedSnapshot = {
      savedAt: clock(),
      state: dehydrate(client),
    };
    storage.setItem(key, JSON.stringify(snapshot));
  };

  const unsubscribe = client.getQueryCache().subscribe(() => {
    if (timer !== undefined) return;
    timer = setTimeout(write, throttle);
  });

  return () => {
    disposed = true;
    unsubscribe();
    if (timer !== undefined) clearTimeout(timer);
  };
}

/** Remove the persisted snapshot (logout / privacy). */
export async function clearPersistedCache(
  options: PersistCacheOptions = {}
): Promise<void> {
  const { storage, key } = resolve(options);
  storage.removeItem(key);
}
