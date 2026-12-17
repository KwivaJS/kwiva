// Tag index for Cache (ADR-0019).
//
// One index entry per tag lists the qualified payload keys that carry it.
// Updates are read-modify-write, so they are serialized per tag inside this
// process; drivers with `setMany` get the index write as one call (atomic where
// that driver implements it). Ids whose payload is gone are pruned on every
// touch so an index cannot grow stale forever. Cross-process writers without an
// atomic driver primitive stay best-effort and are repaired by invalidation.

import type { StoreDriver } from "../store/store-contract";

interface TagRecord {
  keys: string[];
}

function asKeys(value: unknown): string[] {
  if (typeof value !== "object" || value === null) return [];
  const keys = (value as { keys?: unknown }).keys;
  if (!Array.isArray(keys)) return [];
  return keys.filter((key): key is string => typeof key === "string");
}

/** `undefined` expiry means "never" and therefore wins over any timestamp. */
function laterExpiry(
  a: number | undefined,
  b: number | undefined
): number | undefined {
  if (a === undefined || b === undefined) return undefined;
  return Math.max(a, b);
}

export class TagIndex {
  private readonly tails = new Map<string, Promise<unknown>>();

  constructor(
    private readonly driver: StoreDriver,
    private readonly keyOf: (tag: string) => string
  ) {}

  /** Record `payloadKey` under every tag, pruning dead ids first. */
  async add(
    payloadKey: string,
    tags: string[],
    expiresAt?: number
  ): Promise<void> {
    for (const tag of tags) {
      await this.exclusive(tag, async () => {
        const key = this.keyOf(tag);
        const entry = await this.driver.get(key);
        const keys = await this.prune(asKeys(entry?.value));
        if (!keys.includes(payloadKey)) keys.push(payloadKey);
        await this.write(key, keys, laterExpiry(entry?.expiresAt, expiresAt));
      });
    }
  }

  /** Delete every live payload under `tags`; returns how many were deleted. */
  async invalidate(tags: string[]): Promise<number> {
    let deleted = 0;
    for (const tag of tags) {
      deleted += await this.exclusive(tag, async () => {
        const key = this.keyOf(tag);
        const entry = await this.driver.get(key);
        if (entry === undefined) return 0;
        const keys = await this.prune(asKeys(entry.value));
        for (const payload of keys) {
          await this.driver.delete(payload);
        }
        await this.driver.delete(key);
        return keys.length;
      });
    }
    return deleted;
  }

  /** Drop ids that no longer resolve; preserves order and removes duplicates. */
  private async prune(keys: string[]): Promise<string[]> {
    const unique = [...new Set(keys)];
    if (this.driver.getMany !== undefined) {
      const entries = await this.driver.getMany(unique);
      return unique.filter((_, index) => entries[index] !== undefined);
    }
    const live: string[] = [];
    for (const key of unique) {
      if (await this.driver.has(key)) live.push(key);
    }
    return live;
  }

  private async write(
    key: string,
    keys: string[],
    expiresAt: number | undefined
  ): Promise<void> {
    const record: TagRecord = { keys };
    if (this.driver.setMany !== undefined) {
      await this.driver.setMany([[key, record, expiresAt]]);
      return;
    }
    await this.driver.set(key, record, expiresAt);
  }

  /** Per-tag queue: a read-modify-write never interleaves with another. */
  private async exclusive<T>(tag: string, task: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(tag) ?? Promise.resolve();
    const run = previous.then(task, task);
    const tail = run.then(
      () => undefined,
      () => undefined
    );
    this.tails.set(tag, tail);
    try {
      return await run;
    } finally {
      if (this.tails.get(tag) === tail) this.tails.delete(tag);
    }
  }
}
