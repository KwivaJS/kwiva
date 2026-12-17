// Request headers and cookies are parsed once and shared with the raw-input
// seam (R-07/H-2). `applyHeaders` mutates mutable responses instead of cloning.

import { afterEach, describe, expect, test } from "bun:test";
import { createAppContext, createLogger } from "@kwivajs/core";

import { DEFAULT_SERVER_CONFIG, setServerConfig } from "../server/options";
import {
  applyHeaders,
  buildCtx,
  clientIpOf,
  cookiesOf,
  headersOf,
} from "./context";

const app = createAppContext(
  {} as never,
  {},
  {},
  {},
  {},
  createLogger({ level: "error" })
);

describe("request parsing cache", () => {
  test("buildCtx reuses the cached headers and cookies", () => {
    const request = new Request("http://localhost/", {
      headers: { cookie: "theme=dark", "x-probe": "1" },
    });
    const ctx = buildCtx({ request }, app, {
      params: {},
      query: {},
      body: undefined,
    });
    expect(ctx.headers).toBe(headersOf(request));
    expect(ctx.cookies).toBe(cookiesOf(request));
    expect(ctx.cookies["theme"]).toBe("dark");
  });
});

describe("query and response helpers", () => {
  test("raw query preserves repeated keys without a cast (ADR-0139)", () => {
    const ctx = buildCtx(
      {
        request: new Request("http://localhost/?tag=a&tag=b"),
        query: { tag: ["a", "b"] },
      },
      app,
      { params: {}, query: {}, body: undefined }
    );
    expect(ctx.query["tag"]).toEqual(["a", "b"]);
    expect(ctx.input.query["tag"]).toBeUndefined();
  });

  test("ctx.html is a text/html response with a caller override", () => {
    const ctx = buildCtx({ request: new Request("http://localhost/") }, app, {
      params: {},
      query: {},
      body: undefined,
    });
    const res = ctx.html("<h1>Hello</h1>", { status: 201 });
    expect(res.status).toBe(201);
    expect(res.headers.get("content-type")).toContain("text/html");
  });
});

describe("clientIpOf", () => {
  afterEach(() => setServerConfig(DEFAULT_SERVER_CONFIG));
  const request = new Request("http://localhost/", {
    headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
  });
  const server = { requestIP: () => ({ address: "192.0.2.10" }) };

  test("ignores proxy headers unless trustProxy is enabled", () => {
    setServerConfig({ trustProxy: false });
    expect(clientIpOf(request, server)).toBe("192.0.2.10");
  });

  test("honours proxy headers when trustProxy is enabled", () => {
    setServerConfig({ trustProxy: true });
    expect(clientIpOf(request, server)).toBe("203.0.113.9");
  });

  test("falls back to unknown without a server", () => {
    setServerConfig({ trustProxy: false });
    expect(clientIpOf(new Request("http://localhost/"))).toBe("unknown");
  });
});

describe("applyHeaders", () => {
  test("sets headers on a mutable response without cloning", () => {
    const ctx = buildCtx({ request: new Request("http://localhost/") }, app, {
      params: {},
      query: {},
      body: undefined,
    });
    ctx.header("x-staged", "yes");
    const response = new Response("body");
    expect(applyHeaders(ctx, response)).toBe(response);
    expect(response.headers.get("x-staged")).toBe("yes");
  });

  test("keeps every staged Set-Cookie", () => {
    const ctx = buildCtx({ request: new Request("http://localhost/") }, app, {
      params: {},
      query: {},
      body: undefined,
    });
    ctx.header("Set-Cookie", "a=1; Path=/");
    ctx.header("Set-Cookie", "b=2; Path=/");
    const response = new Response("body");
    applyHeaders(ctx, response);
    expect(response.headers.getSetCookie()).toEqual([
      "a=1; Path=/",
      "b=2; Path=/",
    ]);
  });

  test("clones an immutable response", () => {
    const ctx = buildCtx({ request: new Request("http://localhost/") }, app, {
      params: {},
      query: {},
      body: undefined,
    });
    ctx.header("x-staged", "yes");
    // Bun does not enforce the Fetch "immutable" header guard, so emulate a
    // response whose headers cannot be set (as from `fetch` in other runtimes).
    const real = new Response("body", { headers: { "x-locked": "1" } });
    const immutable = new Proxy(real, {
      get(target, property) {
        if (property === "headers") {
          return new Proxy(target.headers, {
            get(headers, key) {
              if (key === "set")
                return () => {
                  throw new TypeError("immutable headers");
                };
              const value = Reflect.get(headers, key, headers);
              return typeof value === "function" ? value.bind(headers) : value;
            },
          });
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const applied = applyHeaders(ctx, immutable);
    expect(applied).not.toBe(immutable);
    expect(applied.headers.get("x-staged")).toBe("yes");
  });
});
