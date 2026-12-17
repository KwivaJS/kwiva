// Context shape: one object, shared prototype methods, lazy fields.

import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger } from "@kwivajs/core";

import { drainAllWaitUntil } from "../pipeline/context";
import { applyHeaders } from "../pipeline/headers";
import { createHttpContext, queryOf, splitUrl } from "./context";

const app = createAppContext(
  {} as never,
  {},
  {},
  {},
  {},
  createLogger({ level: "error" })
);

function make(
  request = new Request("http://localhost/?a=1", {
    headers: { cookie: "theme=dark", "x-probe": "1" },
  })
) {
  return createHttpContext({
    request,
    app,
    params: {},
    query: queryOf("?a=1"),
    body: undefined,
    input: { params: {}, query: {}, body: null },
  });
}

describe("createHttpContext", () => {
  test("one object per request with shared prototype helpers", () => {
    const first = make();
    const second = make();
    expect(Object.getPrototypeOf(first)).toBe(Object.getPrototypeOf(second));
    expect(first.json).toBe(second.json);
    expect(first.text).toBe(second.text);
  });

  test("headers and cookies parse lazily and cache", () => {
    const ctx = make();
    expect((ctx as unknown as { _headers?: unknown })._headers).toBeUndefined();
    const headers = ctx.headers;
    expect(headers["x-probe"]).toBe("1");
    expect(ctx.headers).toBe(headers);
    expect(ctx.cookies["theme"]).toBe("dark");
    expect(ctx.cookies["theme"]).toBe("dark");
  });

  test("no Response is allocated until requested", () => {
    const ctx = make();
    expect(
      (ctx as unknown as { _response?: Response })._response
    ).toBeUndefined();
    const response = ctx.response;
    expect(response).toBeInstanceOf(Response);
    expect(ctx.response).toBe(response);
  });

  test("exposes the documented fields", () => {
    const ctx = make();
    expect(ctx.request).toBeInstanceOf(Request);
    expect(ctx.params).toEqual({});
    expect(ctx.query).toEqual({ a: "1" });
    expect(ctx.body).toBeUndefined();
    expect(ctx.store).toEqual({});
    expect(ctx.bound).toEqual({});
    expect(ctx.session).toBeNull();
    expect(ctx.user).toBeNull();
    expect(ctx.context).toBe(app);
    expect(typeof ctx.ip).toBe("string");
    expect(ctx.input).toEqual({ params: {}, query: {}, body: null });
  });

  test("stateful helpers are destructurable", () => {
    const ctx = make();
    const { stream, header, waitUntil, setHeaders } = ctx;
    expect(typeof stream).toBe("function");
    expect(typeof header).toBe("function");
    expect(typeof waitUntil).toBe("function");
    expect(typeof setHeaders).toBe("function");
  });

  test("staged headers accumulate multi-value and replace single-value", () => {
    const ctx = make();
    ctx.header("Set-Cookie", "a=1");
    ctx.header("Set-Cookie", "b=2");
    ctx.header("x-extra", "first");
    ctx.setHeaders({ "x-extra": "second" });
    const response = applyHeaders(ctx, new Response("ok"));
    expect(response.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
    expect(response.headers.get("x-extra")).toBe("second");
  });

  test("waitUntil work is drained on shutdown", async () => {
    const ctx = make();
    let finished = false;
    ctx.waitUntil(
      new Promise<void>((resolve) => {
        setTimeout(() => {
          finished = true;
          resolve();
        }, 10);
      })
    );
    await drainAllWaitUntil();
    expect(finished).toBe(true);
  });
});

describe("splitUrl", () => {
  test("splits absolute and relative targets without allocating a URL", () => {
    expect(splitUrl("http://localhost/api/hello?x=1")).toEqual({
      pathname: "/api/hello",
      search: "?x=1",
    });
    expect(splitUrl("http://localhost")).toEqual({
      pathname: "/",
      search: "",
    });
    expect(splitUrl("http://localhost?x=1")).toEqual({
      pathname: "/",
      search: "?x=1",
    });
    expect(splitUrl("/api?x=1")).toEqual({ pathname: "/api", search: "?x=1" });
  });
});

describe("queryOf", () => {
  test("repeated keys become arrays; empty stays a shared bag", () => {
    expect(queryOf("?tag=a&tag=b&one=1")).toEqual({
      tag: ["a", "b"],
      one: "1",
    });
    expect(queryOf("")).toBe(queryOf(""));
  });

  test("plain query strings parse without URLSearchParams", () => {
    expect(queryOf("?a=1")).toEqual({ a: "1" });
    expect(queryOf("?flag")).toEqual({ flag: "" });
    expect(queryOf("?a=1=2")).toEqual({ a: "1=2" });
    expect(queryOf("?a=1&&b=2&")).toEqual({ a: "1", b: "2" });
    expect(queryOf("?=x")).toEqual({ "": "x" });
  });

  test("encoded query strings still decode through URLSearchParams", () => {
    expect(queryOf("?q=hello%20world&t=a+b")).toEqual({
      q: "hello world",
      t: "a b",
    });
    expect(queryOf("?plus=%2B")).toEqual({ plus: "+" });
  });
});
