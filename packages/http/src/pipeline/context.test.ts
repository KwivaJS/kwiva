// Request headers and cookies are parsed once and shared with the raw-input
// seam (R-07/H-2). `applyHeaders` mutates mutable responses instead of cloning.

import { describe, expect, test } from "bun:test";
import { createAppContext, createLogger } from "@kwiva/core";

import { applyHeaders, buildCtx, cookiesOf, headersOf } from "./context";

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
