// BA-backed secondary storage over `@kwivajs/core` KV.
//
// Better Auth stores sessions, verification values and rate-limit counters in
// secondary storage when configured. The adapter is Kwiva-owned: values are
// strings, TTLs arrive in seconds and are converted to milliseconds, and every
// key is prefixed so auth data cannot collide with other KV users.
//
// Redis is never imported here. When the selector names Redis, the app's
// `src/config/kv.ts` chooses the driver and `@kwivajs/core` owns the connection;
// this adapter only adds a key prefix.

import { getKv } from "@kwivajs/core";

import type { SecondaryStorageConfig } from "../config/auth-config";

/** The subset of BA's `SecondaryStorage` this adapter implements. */
export interface SecondaryStorage {
  get(key: string): Promise<unknown>;
  getAndDelete(key: string): Promise<unknown>;
  increment(key: string, ttl: number): Promise<number>;
  set(key: string, value: string, ttl?: number): Promise<void>;
  delete(key: string): Promise<void>;
}

function toMillis(ttl: number | undefined): { ttl?: number } {
  return ttl === undefined || ttl <= 0 ? {} : { ttl: ttl * 1000 };
}

/** Create a BA `SecondaryStorage` backed by a namespaced Kwiva KV view. */
export function createKvSecondaryStorage(
  namespace = "better_auth"
): SecondaryStorage {
  const kv = getKv().namespace(namespace);
  return {
    async get(key: string): Promise<unknown> {
      return kv.get(key);
    },
    async getAndDelete(key: string): Promise<unknown> {
      const value = await kv.get(key);
      if (value !== undefined) await kv.delete(key);
      return value;
    },
    async increment(key: string, ttl: number): Promise<number> {
      const current = await kv.get(key);
      const next = (typeof current === "number" ? current : 0) + 1;
      // The TTL applies only when the counter is created (BA contract).
      await kv.set(key, next, typeof current === "number" ? {} : toMillis(ttl));
      return next;
    },
    async set(key: string, value: string, ttl?: number): Promise<void> {
      await kv.set(key, value, toMillis(ttl));
    },
    async delete(key: string): Promise<void> {
      await kv.delete(key);
    },
  };
}

/**
 * Resolve the configured secondary-storage adapter. `undefined` leaves BA on
 * its database/memory defaults.
 */
export function createSecondaryStorage(
  config: SecondaryStorageConfig | undefined
): SecondaryStorage | undefined {
  if (config === undefined) return undefined;
  if (config === "kv") return createKvSecondaryStorage();
  if (config.kind === "kv") {
    return createKvSecondaryStorage(config.namespace);
  }
  return createKvSecondaryStorage(config.keyPrefix ?? "better_auth");
}
