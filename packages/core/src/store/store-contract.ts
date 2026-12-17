// StoreDriver contract — shared by the native memory driver and external
// adapters (ADR-0019).
//
// `T` is the stored representation. The memory driver keeps raw values so the
// cache/KV facades never JSON-encode an in-process value; external drivers own
// their codec and hand the facade decoded values back.

/** One opaque value plus its expiry (`undefined` = never expires). */
export interface StoreEntry<T = unknown> {
  value: T;
  expiresAt?: number;
}

/** Opaque key-value storage with lazy expiry. */
export interface StoreDriver<T = unknown> {
  /** Read `key`; undefined on miss or expiry (expired entries are pruned). */
  get(key: string): Promise<StoreEntry<T> | undefined>;
  /** Write `key`; `expiresAt` is a unix-millisecond timestamp. */
  set(key: string, value: T, expiresAt?: number): Promise<void>;
  /** Delete one key (idempotent); true when an entry existed. */
  delete(key: string): Promise<boolean>;
  /** Does an unexpired `key` exist? */
  has(key: string): Promise<boolean>;
  /** Delete every entry this store manages (file driver: `.kwiva` files). */
  clear(): Promise<void>;
  /** All unexpired key identities, optionally filtered by `prefix`. */
  keys(prefix?: string): Promise<string[]>;
  /**
   * Set-if-absent: write `key` only when no unexpired entry exists; true when
   * this call wrote it. The atomic primitive behind cache locks.
   */
  add?(key: string, value: T, expiresAt?: number): Promise<boolean>;
  /**
   * Compare-and-delete: delete `key` only when its stored value equals
   * `value` (the driver's stored representation); true when deleted.
   */
  compareAndDelete?(key: string, value: T): Promise<boolean>;
  /**
   * Compare-and-set: overwrite `key` only when its stored value equals
   * `expected`; true when written. Lets a lease holder extend its expiry
   * without stealing a lock that was re-acquired meanwhile.
   */
  compareAndSet?(
    key: string,
    expected: T,
    value: T,
    expiresAt?: number
  ): Promise<boolean>;
  /** Read several keys in one call; entries align with the input order. */
  getMany?(keys: string[]): Promise<Array<StoreEntry<T> | undefined>>;
  /** Write several entries in one call (`[key, value, expiresAt?]`). */
  setMany?(entries: Array<[string, T, number?]>): Promise<void>;
  /** Atomically add to a numeric entry; returns the new value. */
  increment?(key: string, by: number): Promise<number>;
  /** Release connections; the driver may reopen on the next operation. */
  disconnect?(): Promise<void>;
}
