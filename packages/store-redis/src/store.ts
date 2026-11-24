// Redis StoreDriver. `ioredis` is sealed in this package; the rest of the
// framework only sees the StoreDriver contract from @kwiva/core.

import {
  registerStoreDriver,
  type StoreDriver,
  type StoreEntry,
  unregisterStoreDriver,
} from "@kwiva/core";
import Redis from "ioredis";

/** The slice of ioredis this driver uses (injectable for tests). */
export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: unknown[]): Promise<unknown>;
  del(key: string): Promise<number>;
  exists(key: string): Promise<number>;
  pttl(key: string): Promise<number>;
  scan(
    cursor: number,
    match: string,
    count: number
  ): Promise<[string, string[]]>;
  disconnect(): void;
}

export interface RedisStoreOptions {
  /** Redis URL (default `REDIS_URL` or `redis://localhost:6379`). */
  readonly url?: string;
  /** Key namespace, applied before the facade's own prefix (default `kwiva:`). */
  readonly prefix?: string;
  /** Inject a client (tests); the driver does not close injected clients. */
  readonly client?: RedisLike;
}

const DEFAULT_PREFIX = "kwiva:";

function createClient(options: RedisStoreOptions): RedisLike {
  const url = options.url ?? process.env.REDIS_URL ?? "redis://localhost:6379";
  return new Redis(url) as unknown as RedisLike;
}

/** Kwiva StoreDriver backed by Redis, with lazy expiry and scoped `clear`. */
export class RedisStore implements StoreDriver {
  private readonly client: RedisLike;
  private readonly prefix: string;
  private readonly ownsClient: boolean;

  constructor(options: RedisStoreOptions = {}) {
    this.prefix = options.prefix ?? DEFAULT_PREFIX;
    this.ownsClient = options.client === undefined;
    this.client = options.client ?? createClient(options);
  }

  private qualify(key: string): string {
    return `${this.prefix}${key}`;
  }

  private async scanAll(): Promise<string[]> {
    const found: string[] = [];
    let cursor = 0;
    // Bound the loop so a busy keyspace cannot spin forever.
    for (let step = 0; step < 10_000; step += 1) {
      const [next, keys] = await this.client.scan(
        cursor,
        `${this.prefix}*`,
        100
      );
      found.push(...keys);
      cursor = Number(next);
      if (cursor === 0) break;
    }
    return found;
  }

  async get(key: string): Promise<StoreEntry | undefined> {
    const qualified = this.qualify(key);
    const value = await this.client.get(qualified);
    if (value === null) return undefined;
    const ttl = await this.client.pttl(qualified);
    return ttl > 0 ? { value, expiresAt: Date.now() + ttl } : { value };
  }

  async set(key: string, value: string, expiresAt?: number): Promise<void> {
    const qualified = this.qualify(key);
    if (expiresAt === undefined) {
      await this.client.set(qualified, value);
      return;
    }
    const ttl = expiresAt - Date.now();
    if (ttl <= 0) {
      await this.client.del(qualified);
      return;
    }
    await this.client.set(qualified, value, "PX", ttl);
  }

  async delete(key: string): Promise<void> {
    await this.client.del(this.qualify(key));
  }

  async has(key: string): Promise<boolean> {
    return (await this.client.exists(this.qualify(key))) > 0;
  }

  async clear(): Promise<void> {
    for (const key of await this.scanAll()) await this.client.del(key);
  }

  async keys(): Promise<string[]> {
    const keys = await this.scanAll();
    return keys
      .map((key) =>
        key.startsWith(this.prefix) ? key.slice(this.prefix.length) : key
      )
      .sort();
  }

  /** Close the client this driver created (injected clients stay open). */
  disconnect(): void {
    if (this.ownsClient) this.client.disconnect();
  }
}

/** Define a Redis-backed store driver (ADR-0009 `defineX` contract). */
export function defineRedisStore(options: RedisStoreOptions = {}): RedisStore {
  return new RedisStore(options);
}

/**
 * Register `driver: "redis-direct"` for `createStore`. Returns an uninstaller.
 */
export function installRedisStore(options: RedisStoreOptions = {}): () => void {
  registerStoreDriver("redis-direct", () => defineRedisStore(options));
  return () => unregisterStoreDriver("redis-direct");
}
