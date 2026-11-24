// Query-cache persistence — survive reloads without a service worker (M4,
// R2b Wave 3).
//
// Snapshot format and dehydrate/hydrate are owned by TanStack's persister
// core; Kwiva keeps only the storage binding, clock seam, and write throttle.

import {
  persistQueryClientSave,
  type PersistedClient,
  type Persister,
} from "@tanstack/query-persist-client-core";
import {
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

/** Bind the official Persister contract to a Kwiva `CacheStorage`. */
function createPersister(
  storage: CacheStorage,
  key: string,
  clock: () => number
): Persister {
  return {
    persistClient(client: PersistedClient): void {
      // Stamp with the Kwiva clock so the `now` seam controls maxAge too.
      storage.setItem(key, JSON.stringify({ ...client, timestamp: clock() }));
    },
    removeClient(): void {
      storage.removeItem(key);
    },
    restoreClient(): undefined {
      // Restore is synchronous for API compatibility; see enableCachePersistence.
      return undefined;
    },
  };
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
  const persister = createPersister(storage, key, clock);

  const raw = storage.getItem(key);
  if (raw !== null && raw !== "") {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const savedAt =
        typeof parsed.savedAt === "number"
          ? parsed.savedAt
          : typeof parsed.timestamp === "number"
            ? parsed.timestamp
            : undefined;
      const state = (parsed.state ?? parsed.clientState) as
        DehydratedState | undefined;
      if (
        savedAt !== undefined &&
        clock() - savedAt <= maxAge &&
        state !== undefined
      ) {
        hydrate(client, state);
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
    // persistQueryClientSave owns dehydration + the persisted envelope. The
    // first await is after persistClient, so the storage write is synchronous.
    void persistQueryClientSave({ queryClient: client, persister });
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
