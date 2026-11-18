// Keyv adapter — the sealed cache/KV engine (ADR-0019, keyv.org v6).
//
// `keyv` and `@keyv/*` are imported only in this file (engineering-coding-
// standard rule 4). Everything here speaks the Kwiva StoreDriver contract
// (string values, absolute expiry) and hides Keyv types from facades.

import Keyv from "keyv";
import { createLogger } from "../logger/logger";
import type { StoreDriver, StoreEntry } from "./store-contract";
import type { StoreDriverName, StorePurpose } from "./types";

export type KeyvDriverName = StoreDriverName;

export interface KeyvStoreConfig {
  driver?: KeyvDriverName | string;
  url?: string;
  file?: { dir?: string };
}

/** Kwiva StoreDriver backed by a Keyv instance (created lazily). */
export class KeyvStore implements StoreDriver {
  private instance: Keyv | undefined;
  private ready: Promise<Keyv> | undefined;

  constructor(
    private readonly config: KeyvStoreConfig,
    private readonly purpose: StorePurpose
  ) {
    void this.ensureReady();
  }

  /** Create the lazily-reopened instance promise and surface init failures. */
  private ensureReady(): Promise<Keyv> {
    if (this.ready === undefined) {
      this.ready = this.create();
      this.ready.catch((error: unknown) => {
        createLogger().error("keyv store failed to initialize", {
          driver: this.config.driver ?? "memory",
          purpose: this.purpose,
          cause: error instanceof Error ? error.message : String(error),
        });
      });
    }
    return this.ready;
  }

  private async create(): Promise<Keyv> {
    const driver = this.config.driver ?? "memory";
    const namespace = `kwiva-${this.purpose}`;
    const table = `kwiva_${this.purpose}`;
    const make = (store?: unknown): Keyv => {
      const kv =
        store === undefined
          ? (new Keyv({ namespace }) as Keyv)
          : (new Keyv({ store: store as never, namespace }) as Keyv);
      kv.on("error", (error: unknown) => {
        createLogger().error(`keyv ${this.purpose} store error`, {
          driver,
          cause: error instanceof Error ? error.message : String(error),
        });
      });
      return kv;
    };
    if (driver === "memory") return make();
    if (driver === "file" || driver === "sqlite") {
      const dir = this.config.file?.dir ?? "./var/cache";
      const file = filePath(dir);
      const { default: KeyvSqlite } = await import("@keyv/sqlite");
      const store = new KeyvSqlite({
        uri: `sqlite://${file}`,
        table,
        wal: true,
      });
      return make(store);
    }
    if (driver === "redis") {
      const url =
        this.config.url ??
        process.env.CACHE_URL ??
        process.env.REDIS_URL ??
        "redis://localhost:6379";
      const { default: KeyvRedis } = await import("@keyv/redis");
      const store = new KeyvRedis(url);
      return make(store);
    }
    if (driver === "postgres") {
      const url =
        this.config.url ??
        process.env.CACHE_URL ??
        process.env.DATABASE_URL ??
        "postgresql://localhost:5432";
      const { default: KeyvPostgres } = await import("@keyv/postgres");
      const store = new KeyvPostgres({ uri: url, table });
      return make(store);
    }
    throw new Error(
      `unknown keyv driver "${driver}" (expected memory|sqlite|redis|postgres)`
    );
  }

  private async kv(): Promise<Keyv> {
    this.instance ??= await this.ensureReady();
    return this.instance;
  }

  async get(key: string): Promise<StoreEntry | undefined> {
    const kv = await this.kv();
    const raw = await kv.getRaw(key);
    if (raw === undefined) return undefined;
    if (typeof raw === "string") return { value: raw };
    const value = raw.value;
    if (typeof value !== "string") return undefined;
    return {
      value,
      ...(raw.expires === undefined ? {} : { expiresAt: raw.expires }),
    };
  }

  async set(key: string, value: string, expiresAt?: number): Promise<void> {
    const kv = await this.kv();
    const ttl = expiresAt === undefined ? undefined : expiresAt - Date.now();
    if (ttl !== undefined && ttl <= 0) {
      await kv.delete(key);
      return;
    }
    const ok =
      ttl === undefined
        ? await kv.set(key, value)
        : await kv.set(key, value, ttl);
    if (!ok) throw new Error(`keyv store rejected key "${key}"`);
  }

  async delete(key: string): Promise<void> {
    await (await this.kv()).delete(key);
  }

  async has(key: string): Promise<boolean> {
    return (await this.kv()).has(key);
  }

  async clear(): Promise<void> {
    await (await this.kv()).clear();
  }

  async keys(): Promise<string[]> {
    const kv = await this.kv();
    const out: string[] = [];
    for await (const [key] of kv.iterator()) {
      out.push(key);
    }
    return out.sort();
  }

  /** Release connections; the next operation reopens a fresh instance. */
  async disconnect(): Promise<void> {
    if (this.instance === undefined && this.ready === undefined) return;
    const kv = await this.ensureReady();
    await kv.disconnect();
    this.instance = undefined;
    this.ready = undefined;
  }
}

/** Build the configured Keyv-backed store. */
export function createKeyvDriver(
  config: KeyvStoreConfig = {},
  purpose: StorePurpose = "kv"
): StoreDriver {
  return new KeyvStore(config, purpose);
}

function filePath(dir: string): string {
  return dir.endsWith(".sqlite")
    ? dir
    : `${dir.replace(/[/\\]+$/, "")}/keyv.sqlite`;
}
