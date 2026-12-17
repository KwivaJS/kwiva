// Route rules — pattern parsing, specificity merge, method scope, resets.

import { describe, expect, test } from "bun:test";

import { compileRouteRules, mergeRouteRules, splitRuleKey } from "./compile";
import { cacheRuleOf } from "./apply";

describe("splitRuleKey", () => {
  test("reads an optional method prefix", () => {
    expect(splitRuleKey("GET /api/**")).toEqual({
      method: "GET",
      path: "/api/**",
    });
    expect(splitRuleKey("post /posts/:id")).toEqual({
      method: "POST",
      path: "/posts/:id",
    });
  });

  test("normalizes a bare path", () => {
    expect(splitRuleKey("/api/**")).toEqual({ path: "/api/**" });
    expect(splitRuleKey("api/**")).toEqual({ path: "/api/**" });
  });
});

describe("compileRouteRules", () => {
  test("merges least to most specific", () => {
    const rules = compileRouteRules({
      "/api/**": { headers: { "x-scope": "api", "x-base": "1" } },
      "/api/users/**": { headers: { "x-scope": "users" } },
    });
    expect(rules.match("GET", "/api/users/42")).toEqual({
      headers: { "x-scope": "users", "x-base": "1" },
    });
  });

  test("method-scoped keys layer on path rules", () => {
    const rules = compileRouteRules({
      "/api/users/**": { headers: { "x-scope": "users" } },
      "GET /**": { headers: { "x-method": "get" } },
    });
    expect(rules.match("GET", "/api/users/42").headers).toEqual({
      "x-scope": "users",
      "x-method": "get",
    });
    // The method rule never leaks into another method.
    expect(rules.match("POST", "/api/users/42").headers).toEqual({
      "x-scope": "users",
    });
  });

  test("HEAD folds GET rules, then HEAD rules", () => {
    const rules = compileRouteRules({
      "GET /page": { headers: { "x-get": "1" } },
      "HEAD /page": { headers: { "x-head": "1" } },
    });
    expect(rules.match("HEAD", "/page").headers).toEqual({
      "x-get": "1",
      "x-head": "1",
    });
  });

  test("false disables an inherited cache", () => {
    const rules = compileRouteRules({
      "/api/**": { cache: { maxAge: 60 }, headers: { "x-api": "1" } },
      "/api/private/**": { cache: false },
    });
    expect(rules.match("GET", "/api/private/keys").cache).toBe(false);
    expect(rules.match("GET", "/api/private/keys").headers).toEqual({
      "x-api": "1",
    });
    expect(rules.match("GET", "/api/public").cache).toEqual({ maxAge: 60 });
  });

  test("cache objects merge across levels", () => {
    const rules = compileRouteRules({
      "/shop/**": { cache: { maxAge: 30, tags: ["shop"] } },
      "GET /shop/:id": { cache: { tags: ["item"] } },
    });
    expect(rules.match("GET", "/shop/7").cache).toEqual({
      maxAge: 30,
      tags: ["item"],
    });
  });

  test("false cancels an inherited swr shorthand", () => {
    const rules = compileRouteRules({
      "/news/**": { swr: 60 },
      "/news/private/**": { cache: false },
    });
    expect(cacheRuleOf(rules.match("GET", "/news/private/x"))).toBe(false);
    expect(cacheRuleOf(rules.match("GET", "/news/x"))).toEqual({
      maxAge: 60,
      staleMaxAge: 60,
      swr: true,
    });
  });

  test("no match yields an empty rule", () => {
    const rules = compileRouteRules({ "/api/**": { proxy: "/x" } });
    expect(rules.match("GET", "/other")).toEqual({});
  });
});

describe("mergeRouteRules", () => {
  test("merges headers and replaces single-valued keys", () => {
    const merged = mergeRouteRules(
      { headers: { a: "1" }, redirect: "/one", cors: { methods: ["GET"] } },
      { headers: { b: "2" }, redirect: "/two", cors: { maxAge: 5 } }
    );
    expect(merged.headers).toEqual({ a: "1", b: "2" });
    expect(merged.redirect).toBe("/two");
    expect(merged.cors).toEqual({ methods: ["GET"], maxAge: 5 });
  });

  test("false removes a key instead of overriding it", () => {
    const merged = mergeRouteRules(
      { cache: { maxAge: 1 }, cors: true },
      { cache: false, cors: false }
    );
    expect(merged.cache).toBe(false);
    expect(merged.cors).toBeUndefined();
  });
});
