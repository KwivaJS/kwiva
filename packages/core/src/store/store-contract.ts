// StoreDriver contract — shared by memory and file drivers (ADR-0019).

/** One opaque value plus its expiry (`undefined` = never expires). */
export interface StoreEntry {
  value: string;
  expiresAt?: number;
}

/** Opaque key-value storage with lazy expiry. */
export interface StoreDriver {
  /** Read `key`; undefined on miss or expiry (expired entries are pruned). */
  get(key: string): Promise<StoreEntry | undefined>;
  /** Write `key`; `expiresAt` is a unix-millisecond timestamp. */
  set(key: string, value: string, expiresAt?: number): Promise<void>;
  /** Delete one key (idempotent). */
  delete(key: string): Promise<void>;
  /** Does an unexpired `key` exist? */
  has(key: string): Promise<boolean>;
  /** Delete every entry this store manages (file driver: `.kwiva` files). */
  clear(): Promise<void>;
  /** All unexpired key identities (driver-specific; not reversible on file). */
  keys(): Promise<string[]>;
}
