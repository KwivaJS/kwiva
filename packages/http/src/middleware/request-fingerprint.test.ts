import { describe, expect, test } from "bun:test";

import { requestFingerprint } from "./request-fingerprint";
import type { HttpContext } from "../pipeline/context";

interface FakeRequest {
  ip?: string;
  method?: string;
  url?: string;
  userAgent?: string;
}

function fakeCtx(init: FakeRequest = {}): HttpContext {
  const headers: Record<string, string | undefined> = {};
  if (init.userAgent !== undefined) headers["user-agent"] = init.userAgent;
  const request = new Request(init.url ?? "http://localhost/a/b?x=1", {
    method: init.method ?? "GET",
  });
  return {
    request,
    headers,
    ip: init.ip ?? "127.0.0.1",
  } as unknown as HttpContext;
}

describe("requestFingerprint", () => {
  test("returns a stable lowercase sha-256 hex digest", async () => {
    const ctx = fakeCtx();
    const first = await requestFingerprint(ctx);
    const second = await requestFingerprint(ctx);
    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    // Same inputs on a different ctx object produce the same digest.
    expect(await requestFingerprint(fakeCtx())).toBe(first);
  });

  test("is sensitive to ip", async () => {
    const a = await requestFingerprint(fakeCtx({ ip: "10.0.0.1" }));
    const b = await requestFingerprint(fakeCtx({ ip: "10.0.0.2" }));
    expect(a).not.toBe(b);
  });

  test("is sensitive to method", async () => {
    const a = await requestFingerprint(fakeCtx({ method: "GET" }));
    const b = await requestFingerprint(fakeCtx({ method: "POST" }));
    expect(a).not.toBe(b);
  });

  test("is sensitive to path but not to the query string", async () => {
    const base = await requestFingerprint(
      fakeCtx({ url: "http://localhost/a/b?x=1" })
    );
    expect(
      await requestFingerprint(fakeCtx({ url: "http://localhost/a/b?x=2" }))
    ).toBe(base);
    expect(
      await requestFingerprint(fakeCtx({ url: "http://localhost/a/c?x=1" }))
    ).not.toBe(base);
  });

  test("is sensitive to the user agent, including its absence", async () => {
    const ua = await requestFingerprint(fakeCtx({ userAgent: "curl/8" }));
    const other = await requestFingerprint(fakeCtx({ userAgent: "wget/1" }));
    const none = await requestFingerprint(fakeCtx());
    expect(ua).not.toBe(other);
    expect(ua).not.toBe(none);
    expect(none).toMatch(/^[0-9a-f]{64}$/);
  });

  test("ignores include order for the same component set", async () => {
    const a = await requestFingerprint(fakeCtx(), { include: ["ip", "path"] });
    const b = await requestFingerprint(fakeCtx(), { include: ["path", "ip"] });
    expect(a).toBe(b);
  });

  test("different include sets produce different digests", async () => {
    const ctx = fakeCtx();
    const all = await requestFingerprint(ctx);
    const ipOnly = await requestFingerprint(ctx, { include: ["ip"] });
    const withoutIp = await requestFingerprint(ctx, {
      include: ["method", "path", "userAgent"],
    });
    expect(new Set([all, ipOnly, withoutIp]).size).toBe(3);
  });

  test("an empty include set hashes only the format marker", async () => {
    const a = await requestFingerprint(fakeCtx({ ip: "1.1.1.1" }), {
      include: [],
    });
    const b = await requestFingerprint(fakeCtx({ ip: "2.2.2.2" }), {
      include: [],
    });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});
