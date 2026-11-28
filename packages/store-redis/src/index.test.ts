import { createStore } from "@kwiva/core";
import { describe, expect, test } from "bun:test";

import { createRedisStore } from "./store";
import { installRedisStore, RedisStore } from "./index";
import type { RedisLike } from "./index";

class FakeRedis implements RedisLike {
  readonly data = new Map<string, { value: string; expires?: number }>();
  closed = false;

  async get(key: string): Promise<string | null> {
    const entry = this.data.get(key);
    if (entry === undefined) return null;
    if (entry.expires !== undefined && entry.expires <= Date.now()) {
      this.data.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ...args: unknown[]): Promise<unknown> {
    const ttl = args[0] === "PX" ? Number(args[1]) : undefined;
    this.data.set(key, {
      value,
      ...(ttl === undefined ? {} : { expires: Date.now() + ttl }),
    });
    return "OK";
  }

  async del(key: string): Promise<number> {
    return this.data.delete(key) ? 1 : 0;
  }

  async exists(key: string): Promise<number> {
    return (await this.get(key)) === null ? 0 : 1;
  }

  async pttl(key: string): Promise<number> {
    const entry = this.data.get(key);
    if (entry === undefined) return -2;
    if (entry.expires === undefined) return -1;
    return Math.max(entry.expires - Date.now(), -1);
  }

  async scan(
    _cursor: number,
    match: string,
    _count: number
  ): Promise<[string, string[]]> {
    const prefix = match.endsWith("*") ? match.slice(0, -1) : match;
    return ["0", [...this.data.keys()].filter((key) => key.startsWith(prefix))];
  }

  disconnect(): void {
    this.closed = true;
  }
}

describe("RedisStore", () => {
  test("round-trips values with an absolute expiry", async () => {
    const client = new FakeRedis();
    const store = createRedisStore({ client });
    await store.set("a", "1", Date.now() + 60_000);
    expect(await store.get("a")).toMatchObject({ value: "1" });
    expect((await store.get("a"))?.expiresAt).toBeGreaterThan(Date.now());
    expect(await store.has("a")).toBe(true);
    await store.delete("a");
    expect(await store.get("a")).toBeUndefined();
  });

  test("scopes keys() and clear() to its prefix", async () => {
    const client = new FakeRedis();
    const store = new RedisStore({ client, prefix: "kwiva:" });
    await store.set("one", "1");
    await client.set("other:two", "2");
    expect(await store.keys()).toEqual(["one"]);
    await store.clear();
    expect(await store.keys()).toEqual([]);
    expect(client.data.has("other:two")).toBe(true);
  });

  test("does not close an injected client and registers a driver", async () => {
    const client = new FakeRedis();
    const driver = createRedisStore({ client });
    expect(driver).toBeInstanceOf(RedisStore);
    const uninstall = installRedisStore({ client });
    const fromConfig = createStore({ driver: "redis-direct" }, "cache");
    expect(fromConfig).toBeInstanceOf(RedisStore);
    uninstall();
    driver.disconnect();
    expect(client.closed).toBe(false);
  });
});
