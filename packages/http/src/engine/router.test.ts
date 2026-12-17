// Router precedence, params allocation, and 404/405 behavior.

import { describe, expect, test } from "bun:test";

import { EMPTY_PARAMS, normalizePath, Router } from "./router";

describe("Router", () => {
  test("static routes hit the map fast path with shared empty params", () => {
    const router = new Router<string>();
    router.add("GET", "/users/me", "me");
    const first = router.match("GET", "/users/me");
    const second = router.match("GET", "/users/me");
    expect(first).toEqual({
      type: "match",
      route: "me",
      params: EMPTY_PARAMS,
    });
    if (first.type !== "match" || second.type !== "match") {
      throw new Error("expected matches");
    }
    // No params object is allocated per static request.
    expect(first.params).toBe(second.params);
    expect(Object.isFrozen(EMPTY_PARAMS)).toBe(true);
  });

  test("dynamic routes capture and decode params", () => {
    const router = new Router<string>();
    router.add("GET", "/posts/:post/comments/:id", "show");
    expect(router.match("GET", "/posts/hello%20world/comments/7")).toEqual({
      type: "match",
      route: "show",
      params: { post: "hello world", id: "7" },
    });
  });

  test("encoded slashes stay inside one param", () => {
    const router = new Router<string>();
    router.add("GET", "/files/:name", "file");
    expect(router.match("GET", "/files/a%2Fb")).toEqual({
      type: "match",
      route: "file",
      params: { name: "a/b" },
    });
  });

  test("precedence is static > param > wildcard regardless of order", () => {
    const orders = [
      ["static", "param", "wild"],
      ["wild", "param", "static"],
      ["param", "wild", "static"],
    ] as const;
    for (const order of orders) {
      const router = new Router<string>();
      for (const kind of order) {
        if (kind === "static") router.add("GET", "/users/me", "static");
        if (kind === "param") router.add("GET", "/users/:id", "param");
        if (kind === "wild") router.add("GET", "/users/*", "wild");
      }
      expect(router.match("GET", "/users/me")).toMatchObject({
        route: "static",
      });
      expect(router.match("GET", "/users/42")).toMatchObject({
        route: "param",
      });
      expect(router.match("GET", "/users/42/posts")).toMatchObject({
        route: "wild",
        params: { "*": "42/posts" },
      });
    }
  });

  test("backtracks when a static branch dead-ends", () => {
    const router = new Router<string>();
    router.add("GET", "/users/me/settings", "settings");
    router.add("GET", "/users/:id/profile", "profile");
    expect(router.match("GET", "/users/me/profile")).toMatchObject({
      route: "profile",
      params: { id: "me" },
    });
  });

  test("404 when no path exists, 405 with Allow when only the method is wrong", () => {
    const router = new Router<string>();
    router.add("GET", "/posts", "list");
    router.add("POST", "/posts", "create");
    expect(router.match("GET", "/missing")).toEqual({ type: "none" });
    expect(router.match("DELETE", "/posts")).toEqual({
      type: "method",
      allowed: ["GET", "POST"],
    });
  });

  test("the same dynamic path serves different param names", () => {
    const router = new Router<string>();
    router.add("GET", "/users/:id", "one");
    router.add("GET", "/users/:userId/posts", "posts");
    expect(router.match("GET", "/users/7")).toMatchObject({
      params: { id: "7" },
    });
    expect(router.match("GET", "/users/7/posts")).toMatchObject({
      params: { userId: "7" },
    });
  });

  test("trailing and repeated slashes normalize", () => {
    const router = new Router<string>();
    router.add("GET", "/posts/", "list");
    expect(router.match("GET", "/posts")).toMatchObject({ route: "list" });
    expect(router.match("GET", "//posts//")).toMatchObject({ route: "list" });
  });

  test("last registration wins for the same method + path", () => {
    const router = new Router<string>();
    router.add("GET", "/x", "first");
    router.add("GET", "/x", "second");
    expect(router.match("GET", "/x")).toMatchObject({ route: "second" });
    expect(router.size).toBe(1);
  });

  test("a wildcard must be the last segment", () => {
    const router = new Router<string>();
    expect(() => router.add("GET", "/a/*/b", "bad")).toThrow(/wildcard/);
  });

  test("matchAny ignores the method (OPTIONS preflight)", () => {
    const router = new Router<string>();
    router.add("POST", "/cors", "post");
    expect(router.matchAny("/cors")).toEqual({ route: "post", params: {} });
    expect(router.matchAny("/nope")).toBeUndefined();
  });

  test("staticRoute returns the payload directly and normalizes slashes", () => {
    const router = new Router<string>();
    router.add("GET", "/users/me", "me");
    expect(router.staticRoute("GET", "/users/me")).toBe("me");
    expect(router.staticRoute("GET", "/users/me/")).toBe("me");
    expect(router.staticRoute("GET", "//users//me")).toBe("me");
    expect(router.staticRoute("POST", "/users/me")).toBeUndefined();
    expect(router.staticRoute("GET", "/users/42")).toBeUndefined();
  });

  test("plain segments skip percent-decoding; escapes still decode", () => {
    const router = new Router<string>();
    router.add("GET", "/files/:name", "file");
    expect(router.match("GET", "/files/plain")).toMatchObject({
      params: { name: "plain" },
    });
    expect(router.match("GET", "/files/a%20b")).toMatchObject({
      params: { name: "a b" },
    });
  });

  test("normalizePath collapses slashes and trailing separators", () => {
    expect(normalizePath("/")).toBe("/");
    expect(normalizePath("")).toBe("/");
    expect(normalizePath("/a/")).toBe("/a");
    expect(normalizePath("//a//b/")).toBe("/a/b");
  });
});
