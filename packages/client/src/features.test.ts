import { describe, expect, test } from "bun:test";

import { QueryClient } from "@tanstack/react-query";

import { createTokenRefreshFetch } from "./auth/token-refresh";
import {
  clearPersistedCache,
  enableCachePersistence,
  type CacheStorage,
} from "./cache/persist";

function memoryStorage(): CacheStorage & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
    removeItem: (key) => {
      entries.delete(key);
    },
  };
}

describe("token refresh", () => {
  test("refreshes once and retries with the new bearer token", async () => {
    const calls: string[] = [];
    let refreshes = 0;
    const inner = (async (input: RequestInfo | URL) => {
      const request = input as Request;
      calls.push(request.headers.get("authorization") ?? "none");
      return new Response(null, {
        status:
          request.headers.get("authorization") === "Bearer fresh" ? 200 : 401,
      });
    }) as unknown as typeof fetch;
    const fetcher = createTokenRefreshFetch({
      fetch: inner,
      refresh: () => {
        refreshes += 1;
        return "fresh";
      },
    });
    const response = await fetcher("https://example.test/me", {
      headers: { authorization: "Bearer stale" },
    });
    expect(response.status).toBe(200);
    expect(refreshes).toBe(1);
    expect(calls).toEqual(["Bearer stale", "Bearer fresh"]);
  });

  test("passes through when refresh yields no token", async () => {
    let refreshes = 0;
    const inner = (async () =>
      new Response(null, { status: 401 })) as unknown as typeof fetch;
    const fetcher = createTokenRefreshFetch({
      fetch: inner,
      refresh: () => {
        refreshes += 1;
        return null;
      },
    });
    expect((await fetcher("https://example.test")).status).toBe(401);
    expect(refreshes).toBe(1);
  });

  test("a retried 401 does not trigger a second refresh", async () => {
    let refreshes = 0;
    let calls = 0;
    const inner = (async () => {
      calls += 1;
      return new Response(null, { status: 401 });
    }) as unknown as typeof fetch;
    const fetcher = createTokenRefreshFetch({
      fetch: inner,
      refresh: () => {
        refreshes += 1;
        return "fresh";
      },
    });
    expect((await fetcher("https://example.test")).status).toBe(401);
    expect(calls).toBe(2);
    expect(refreshes).toBe(1);
  });
});

describe("cache persistence", () => {
  test("round-trips dehydrated state and honors maxAge", () => {
    const storage = memoryStorage();
    const first = new QueryClient();
    first.setQueryData(["kwiva", "PostsController", "list"], [{ id: 1 }]);
    const dispose = enableCachePersistence({
      storage,
      client: first,
      throttleMs: 0,
      maxAge: 60_000,
    });
    first.setQueryData(["touch"], true);
    // The subscription writes on the next tick (throttle 0).
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        dispose();
        expect(storage.entries.has("kwiva-cache")).toBe(true);

        const second = new QueryClient();
        enableCachePersistence({ storage, client: second })();
        expect(
          second.getQueryData(["kwiva", "PostsController", "list"]) as unknown
        ).toEqual([{ id: 1 }]);

        const expiredStorage = memoryStorage();
        const expired = new QueryClient();
        expired.setQueryData(["x"], 1);
        const disposeExpired = enableCachePersistence({
          storage: expiredStorage,
          client: expired,
          throttleMs: 0,
          maxAge: 1,
          now: () => 1_000,
        });
        expired.setQueryData(["touch"], true);
        setTimeout(() => {
          disposeExpired();
          const late = new QueryClient();
          enableCachePersistence({
            storage: expiredStorage,
            client: late,
            maxAge: 1,
            now: () => 2_000,
          })();
          expect(late.getQueryData(["x"])).toBeUndefined();
          void clearPersistedCache({ storage });
          resolve();
        }, 5);
      }, 5);
    });
  });

  test("discards snapshots written with a different cache version", () => {
    const storage = memoryStorage();
    const first = new QueryClient();
    first.setQueryData(["kwiva", "PostsController", "list"], [{ id: 1 }]);
    const dispose = enableCachePersistence({
      storage,
      client: first,
      buster: "v1",
      throttleMs: 0,
    });
    first.setQueryData(["touch"], true);
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        dispose();
        const second = new QueryClient();
        enableCachePersistence({ storage, client: second, buster: "v2" })();
        expect(
          second.getQueryData(["kwiva", "PostsController", "list"])
        ).toBeUndefined();
        resolve();
      }, 5);
    });
  });
});
