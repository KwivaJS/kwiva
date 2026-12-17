// Native in-memory StoreDriver (ADR-0019).
//
// Values are kept by reference: no JSON encoding, no Date tagging. Batch
// writes and increments run without an await in the middle, so each call is
// atomic within the event loop. Expiry is lazy (checked on read/keys) and
// pruned as entries are observed.

import type { StoreDriver, StoreEntry } from "./store-contract";

interface MemoryRecord {
  value: unknown;
  expiresAt?: number;
}

/** Process-local store; one instance per cache/KV owner. */
export class MemoryStore implements StoreDriver {
  private readonly entries = new Map<string, MemoryRecord>();

  async get(key: string): Promise<StoreEntry | undefined> {
    const record = this.entries.get(key);
    if (record === undefined) return undefined;
    if (this.expired(record)) {
      this.entries.delete(key);
      return undefined;
    }
    return record.expiresAt === undefined
      ? { value: record.value }
      : { value: record.value, expiresAt: record.expiresAt };
  }

  async set(key: string, value: unknown, expiresAt?: number): Promise<void> {
    if (expiresAt !== undefined && expiresAt <= Date.now()) {
      this.entries.delete(key);
      return;
    }
    this.entries.set(
      key,
      expiresAt === undefined ? { value } : { value, expiresAt }
    );
  }

  async delete(key: string): Promise<boolean> {
    return this.entries.delete(key);
  }

  /**
   * Set-if-absent: the existence check and the write run without an await
   * between them, so concurrent callers cannot both win.
   */
  async add(key: string, value: unknown, expiresAt?: number): Promise<boolean> {
    if (expiresAt !== undefined && expiresAt <= Date.now()) return false;
    const record = this.entries.get(key);
    if (record !== undefined && !this.expired(record)) return false;
    this.entries.set(
      key,
      expiresAt === undefined ? { value } : { value, expiresAt }
    );
    return true;
  }

  /** Delete only when the live value is identical to `value`. */
  async compareAndDelete(key: string, value: unknown): Promise<boolean> {
    const record = this.entries.get(key);
    if (record === undefined) return false;
    if (this.expired(record)) {
      this.entries.delete(key);
      return false;
    }
    if (!Object.is(record.value, value)) return false;
    return this.entries.delete(key);
  }

  /** Overwrite only when the live value is identical to `expected`. */
  async compareAndSet(
    key: string,
    expected: unknown,
    value: unknown,
    expiresAt?: number
  ): Promise<boolean> {
    const record = this.entries.get(key);
    if (record === undefined) return false;
    if (this.expired(record)) {
      this.entries.delete(key);
      return false;
    }
    if (!Object.is(record.value, expected)) return false;
    if (expiresAt !== undefined && expiresAt <= Date.now()) {
      this.entries.delete(key);
      return true;
    }
    this.entries.set(
      key,
      expiresAt === undefined ? { value } : { value, expiresAt }
    );
    return true;
  }

  async has(key: string): Promise<boolean> {
    return (await this.get(key)) !== undefined;
  }

  async clear(): Promise<void> {
    this.entries.clear();
  }

  async keys(prefix?: string): Promise<string[]> {
    const now = Date.now();
    const out: string[] = [];
    for (const [key, record] of this.entries) {
      if (record.expiresAt !== undefined && record.expiresAt <= now) {
        this.entries.delete(key);
        continue;
      }
      if (prefix === undefined || key.startsWith(prefix)) out.push(key);
    }
    return out.sort();
  }

  async getMany(keys: string[]): Promise<Array<StoreEntry | undefined>> {
    return Promise.all(keys.map((key) => this.get(key)));
  }

  /** Synchronous body: the whole batch lands before any other task runs. */
  async setMany(entries: Array<[string, unknown, number?]>): Promise<void> {
    const now = Date.now();
    for (const [key, value, expiresAt] of entries) {
      if (expiresAt !== undefined && expiresAt <= now) {
        this.entries.delete(key);
      } else {
        this.entries.set(
          key,
          expiresAt === undefined ? { value } : { value, expiresAt }
        );
      }
    }
  }

  /** Synchronous read-modify-write, so concurrent callers cannot interleave. */
  async increment(key: string, by: number): Promise<number> {
    const record = this.entries.get(key);
    const alive = record !== undefined && !this.expired(record);
    const base =
      alive && typeof record.value === "number" && Number.isFinite(record.value)
        ? record.value
        : 0;
    const next = base + by;
    this.entries.set(
      key,
      alive && record.expiresAt !== undefined
        ? { value: next, expiresAt: record.expiresAt }
        : { value: next }
    );
    return next;
  }

  async disconnect(): Promise<void> {
    this.entries.clear();
  }

  private expired(record: MemoryRecord): boolean {
    return record.expiresAt !== undefined && record.expiresAt <= Date.now();
  }
}
