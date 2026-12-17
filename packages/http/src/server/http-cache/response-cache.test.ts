// Response cache — hit/miss, 304, SWR, bypass, dedupe, tags, tenant keys.

import { beforeEach, describe, expect, test } from "bun:test";
import {
  createAppContext,
  createLogger,
  getCache,
  resetCache,
  runWithTenant,
} from "@kwivajs/core";

import { buildCtx, drainWaitUntil } from "../../pipeline/context";
import { responseCacheKey } from "./key";
import { resolveCacheRule } from "./options";
import {
  cachedHandler,
  invalidateRoute,
  resetResponseCache,
} from "./response-cache";
import type { StoredResponse } from "./stored-response";

function testAppContext() {
  return createAppContext(
    {} as never,
    {},
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

function makeCtx(url: string, init?: RequestInit) {
  const request = new Request(url, init);
  return buildCtx({ request }, testAppContext(), {
    params: {},
    query: {},
    body: undefined,
  });
}

beforeEach(() => {
  resetResponseCache();
  resetCache();
});

describe("cachedHandler", () => {
  test("serves a fresh entry without running the handler again", async () => {
    let calls = 0;
    const handler = cachedHandler(
      () => {
        calls++;
        return { n: calls };
      },
      { maxAge: 60 }
    );
    const first = await handler(makeCtx("http://localhost/products"));
    const second = await handler(makeCtx("http://localhost/products"));
    expect(calls).toBe(1);
    expect(first.headers.get("x-cache")).toBe("MISS");
    expect(second.headers.get("x-cache")).toBe("HIT");
    expect(await first.json()).toEqual({ n: 1 });
    expect(await second.json()).toEqual({ n: 1 });
  });

  test("answers If-None-Match with a 304", async () => {
    const handler = cachedHandler(
      () =>
        new Response("hello", {
          headers: { "content-type": "text/plain" },
        }),
      { maxAge: 60 }
    );
    const first = await handler(makeCtx("http://localhost/hello"));
    const etag = first.headers.get("etag");
    expect(etag).not.toBeNull();
    const second = await handler(
      makeCtx("http://localhost/hello", {
        headers: { "if-none-match": etag ?? "" },
      })
    );
    expect(second.status).toBe(304);
    expect(await second.text()).toBe("");
  });

  test("a conditional request on a miss still gets a 304", async () => {
    let calls = 0;
    const handler = cachedHandler(
      () => {
        calls++;
        return "stable";
      },
      { maxAge: 60 }
    );
    const first = await handler(makeCtx("http://localhost/cond"));
    const etag = first.headers.get("etag") ?? "";
    await invalidateRoute("/cond");
    const second = await handler(
      makeCtx("http://localhost/cond", {
        headers: { "if-none-match": etag },
      })
    );
    expect(calls).toBe(2);
    expect(second.status).toBe(304);
    expect(second.headers.get("x-cache")).toBe("MISS");
  });

  test("synthesizes Cache-Control, Vary and X-Cache", async () => {
    const handler = cachedHandler(() => "ok", {
      maxAge: 30,
      swr: true,
      staleMaxAge: 10,
    });
    const response = await handler(makeCtx("http://localhost/headers"));
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=30, stale-while-revalidate=10"
    );
    expect(response.headers.get("vary")).toContain("accept-encoding");
    expect(response.headers.get("x-cache")).toBe("MISS");
  });

  test("serves stale under SWR and refreshes through waitUntil", async () => {
    let calls = 0;
    const handler = cachedHandler(() => `v${++calls}`, {
      maxAge: 0,
      staleMaxAge: 60,
      swr: true,
    });
    const first = await handler(makeCtx("http://localhost/swr"));
    expect(await first.text()).toBe("v1");
    const ctx = makeCtx("http://localhost/swr");
    const second = await handler(ctx);
    expect(await second.text()).toBe("v1");
    expect(second.headers.get("x-cache")).toBe("STALE");
    await drainWaitUntil(ctx);
    const rule = resolveCacheRule({ maxAge: 0, staleMaxAge: 60, swr: true });
    const key = responseCacheKey(new Request("http://localhost/swr"), rule);
    const stored = (await getCache().get(key)) as StoredResponse;
    expect(atob(stored.body)).toBe("v2");
  });

  test("bypasses credentialed requests unless allowed", async () => {
    let calls = 0;
    const handler = cachedHandler(
      () => {
        calls++;
        return "private";
      },
      { maxAge: 60 }
    );
    const init = { headers: { authorization: "Bearer token" } };
    await handler(makeCtx("http://localhost/private", init));
    await handler(makeCtx("http://localhost/private", init));
    expect(calls).toBe(2);
    const response = await handler(makeCtx("http://localhost/private", init));
    expect(response.headers.get("x-cache")).toBe("BYPASS");
  });

  test("allowAuthorization keys entries by credential", async () => {
    let calls = 0;
    const handler = cachedHandler(
      () => {
        calls++;
        return "me";
      },
      { maxAge: 60, allowAuthorization: true }
    );
    const call = (token: string) =>
      handler(
        makeCtx("http://localhost/me", {
          headers: { authorization: `Bearer ${token}` },
        })
      );
    await call("a");
    await call("a");
    expect(calls).toBe(1);
    await call("b");
    expect(calls).toBe(2);
  });

  test("allowCookies keys entries by cookie", async () => {
    let calls = 0;
    const handler = cachedHandler(
      () => {
        calls++;
        return "session";
      },
      { maxAge: 60, allowCookies: true }
    );
    const call = (cookie: string) =>
      handler(makeCtx("http://localhost/cart", { headers: { cookie } }));
    await call("cart=1");
    await call("cart=1");
    expect(calls).toBe(1);
    await call("cart=2");
    expect(calls).toBe(2);
  });

  test("only allowlisted query params participate in the key", async () => {
    let calls = 0;
    const handler = cachedHandler(
      () => {
        calls++;
        return calls;
      },
      { maxAge: 60, allowQuery: ["page"] }
    );
    await handler(makeCtx("http://localhost/list?page=1&utm=x"));
    await handler(makeCtx("http://localhost/list?page=1&utm=y"));
    expect(calls).toBe(1);
    await handler(makeCtx("http://localhost/list?page=2"));
    expect(calls).toBe(2);
  });

  test("concurrent misses share one computation", async () => {
    let calls = 0;
    const handler = cachedHandler(
      async () => {
        calls++;
        await new Promise((resolve) => setTimeout(resolve, 10));
        return { calls };
      },
      { maxAge: 60 }
    );
    const [a, b] = await Promise.all([
      handler(makeCtx("http://localhost/slow")),
      handler(makeCtx("http://localhost/slow")),
    ]);
    expect(calls).toBe(1);
    expect(await a.json()).toEqual({ calls: 1 });
    expect(await b.json()).toEqual({ calls: 1 });
  });

  test("tag invalidation purges route entries", async () => {
    let calls = 0;
    const handler = cachedHandler(
      () => {
        calls++;
        return calls;
      },
      { maxAge: 60, tags: ["group"] }
    );
    await handler(makeCtx("http://localhost/tagged"));
    await handler(makeCtx("http://localhost/tagged"));
    expect(calls).toBe(1);
    await invalidateRoute("/tagged");
    await handler(makeCtx("http://localhost/tagged"));
    expect(calls).toBe(2);
  });

  test("tenant scope isolates entries", async () => {
    let calls = 0;
    const handler = cachedHandler(
      () => {
        calls++;
        return calls;
      },
      { maxAge: 60 }
    );
    const call = () => handler(makeCtx("http://localhost/tenant"));
    await runWithTenant({ tenantId: "a" }, call);
    await runWithTenant({ tenantId: "a" }, call);
    expect(calls).toBe(1);
    await runWithTenant({ tenantId: "b" }, call);
    expect(calls).toBe(2);
    await runWithTenant({ tenantId: "a" }, call);
    expect(calls).toBe(2);
  });

  test("streaming requests bypass the cache", async () => {
    let calls = 0;
    const handler = cachedHandler(
      () => {
        calls++;
        return new Response("stream");
      },
      { maxAge: 60 }
    );
    const init = { headers: { accept: "text/event-stream" } };
    await handler(makeCtx("http://localhost/sse", init));
    await handler(makeCtx("http://localhost/sse", init));
    expect(calls).toBe(2);
  });

  test("never stores session-bearing responses", async () => {
    let calls = 0;
    const handler = cachedHandler(
      () => {
        calls++;
        return new Response("x", { headers: { "set-cookie": "sid=1" } });
      },
      { maxAge: 60 }
    );
    await handler(makeCtx("http://localhost/session"));
    await handler(makeCtx("http://localhost/session"));
    expect(calls).toBe(2);
  });
});
