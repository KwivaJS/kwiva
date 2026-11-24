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
import { hydrate, type QueryClient } from "@tanstack/react-query";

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
  /** Cache version; snapshots with a different value are discarded. */
  readonly buster?: string;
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
  clock: () => number,
  buster: string
): Persister {
  return {
    persistClient(client: PersistedClient): void {
      // The official envelope carries clientState/timestamp/buster. The Kwiva
      // clock seam overrides the timestamp so `now` controls maxAge as well.
      storage.setItem(
        key,
        JSON.stringify({ ...client, timestamp: clock(), buster })
      );
    },
    removeClient(): void {
      storage.removeItem(key);
    },
    restoreClient(): undefined {
      // Restore stays synchronous for API compatibility; the official async
      // `persistQueryClientRestore` is intentionally not used here.
      return undefined;
    },
  };
}

function readSnapshot(
  storage: CacheStorage,
  key: string,
  clock: () => number,
  maxAge: number,
  buster: string
): PersistedClient | undefined {
  const raw = storage.getItem(key);
  if (raw === null || raw === "") return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object") return undefined;
    const snapshot = parsed as Partial<PersistedClient>;
    if (
      typeof snapshot.timestamp !== "number" ||
      snapshot.buster !== buster ||
      snapshot.clientState === undefined ||
      clock() - snapshot.timestamp > maxAge
    ) {
      storage.removeItem(key);
      return undefined;
    }
    return snapshot as PersistedClient;
  } catch {
    storage.removeItem(key);
    return undefined;
  }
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
  const buster = options.buster ?? "";
  const client = options.client ?? getQueryClient();
  const persister = createPersister(storage, key, clock, buster);

  const snapshot = readSnapshot(storage, key, clock, maxAge, buster);
  if (snapshot !== undefined) hydrate(client, snapshot.clientState);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const write = (): void => {
    timer = undefined;
    if (disposed) return;
    // persistQueryClientSave owns dehydration + the persisted envelope. The
    // first await is after persistClient, so the storage write is synchronous;
    // any later rejection must not become an unhandled promise failure.
    void persistQueryClientSave({ queryClient: client, persister }).catch(
      () => undefined
    );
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
