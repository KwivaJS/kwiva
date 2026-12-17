// Route rules — shorthand normalization (cache: n, isr, static), merging with
// object rules, resets, and per-route override precedence.

import { afterEach, describe, expect, test } from "bun:test";
import { createAppContext, createLogger } from "@kwivajs/core";

import { cacheRuleOf } from "./apply";
import {
  compileRouteRules,
  mergeRouteRules,
  normalizeRouteRule,
  STATIC_MAX_AGE,
} from "./compile";
import {
  installRouteRules,
  resetRouteRules,
  resolveRouteRules,
} from "./resolve";

function testAppContext(config: Record<string, unknown> = {}) {
  return createAppContext(
    config as never,
    {},
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

afterEach(() => {
  resetRouteRules();
});

describe("normalizeRouteRule", () => {
  test("cache: n becomes a maxAge object", () => {
    expect(normalizeRouteRule({ cache: 30 })).toEqual({
      cache: { maxAge: 30 },
    });
  });

  test("isr: n caches with SWR enabled", () => {
    expect(normalizeRouteRule({ isr: 300 })).toEqual({
      cache: { maxAge: 300, swr: true },
    });
  });

  test("static: true prerenders and caches for a year", () => {
    expect(STATIC_MAX_AGE).toBe(31_536_000);
    expect(normalizeRouteRule({ static: true })).toEqual({
      prerender: true,
      cache: { maxAge: STATIC_MAX_AGE },
    });
  });

  test("object fields win over shorthand at the same layer", () => {
    expect(
      normalizeRouteRule({ isr: 300, cache: { tags: ["catalog"] } })
    ).toEqual({
      cache: { maxAge: 300, swr: true, tags: ["catalog"] },
    });
    expect(normalizeRouteRule({ static: true, cache: { maxAge: 5 } })).toEqual({
      prerender: true,
      cache: { maxAge: 5 },
    });
  });

  test("a cache number wins over isr's maxAge but keeps its SWR", () => {
    expect(normalizeRouteRule({ isr: 300, cache: 60 })).toEqual({
      cache: { maxAge: 60, swr: true },
    });
  });

  test("cache: false resets every shorthand", () => {
    expect(normalizeRouteRule({ isr: 60, cache: false })).toEqual({
      cache: false,
    });
    expect(normalizeRouteRule({ static: true, cache: false })).toEqual({
      prerender: true,
      cache: false,
    });
  });

  test("explicit prerender wins over static at the same layer", () => {
    expect(normalizeRouteRule({ static: true, prerender: false })).toEqual({
      prerender: false,
      cache: { maxAge: STATIC_MAX_AGE },
    });
  });

  test("static: false only emits a prerender reset", () => {
    expect(normalizeRouteRule({ static: false })).toEqual({
      prerender: false,
    });
  });

  test("invalid shorthands are ignored", () => {
    expect(normalizeRouteRule({ cache: -1 })).toEqual({});
    expect(normalizeRouteRule({ cache: Number.NaN })).toEqual({});
    expect(normalizeRouteRule({ cache: Infinity })).toEqual({});
    expect(normalizeRouteRule({ isr: -1 })).toEqual({});
    expect(normalizeRouteRule({ isr: Number.NaN })).toEqual({});
    // A raw config value can carry the wrong runtime type despite the types.
    expect(normalizeRouteRule({ isr: "300" as never })).toEqual({});
  });

  test("fractional seconds are floored and normalization is idempotent", () => {
    const once = normalizeRouteRule({ isr: 1.9 });
    expect(once).toEqual({ cache: { maxAge: 1, swr: true } });
    expect(normalizeRouteRule(once)).toEqual(once);
  });
});

describe("mergeRouteRules with shorthands", () => {
  test("a narrow shorthand merges over an inherited object", () => {
    const merged = mergeRouteRules({ cache: { tags: ["api"] } }, { isr: 60 });
    expect(merged.cache).toEqual({
      maxAge: 60,
      swr: true,
      tags: ["api"],
    });
  });

  test("false resets an inherited isr cache", () => {
    expect(mergeRouteRules({ isr: 60 }, { cache: false }).cache).toBe(false);
  });

  test("a later object re-enables after false", () => {
    expect(mergeRouteRules({ cache: false }, { cache: 10 }).cache).toEqual({
      maxAge: 10,
    });
  });

  test("static keeps inherited cache fields", () => {
    const merged = mergeRouteRules(
      { cache: { tags: ["x"] } },
      { static: true }
    );
    expect(merged.prerender).toBe(true);
    expect(merged.cache).toEqual({
      maxAge: STATIC_MAX_AGE,
      tags: ["x"],
    });
  });

  test("static: false resets an inherited prerender marker", () => {
    expect(
      mergeRouteRules({ prerender: true }, { static: false }).prerender
    ).toBeUndefined();
  });
});

describe("compileRouteRules with shorthands", () => {
  test("compiles shorthand rules per pattern", () => {
    const rules = compileRouteRules({
      "/products/**": { isr: 300, cache: { tags: ["catalog"] } },
      "/pricing/**": { static: true },
    });
    expect(rules.match("GET", "/products/7").cache).toEqual({
      maxAge: 300,
      swr: true,
      tags: ["catalog"],
    });
    expect(rules.match("GET", "/pricing")).toEqual({
      prerender: true,
      cache: { maxAge: STATIC_MAX_AGE },
    });
  });

  test("a more specific false resets an isr shorthand", () => {
    const rules = compileRouteRules({
      "/api/**": { isr: 60 },
      "/api/private/**": { cache: false },
    });
    expect(rules.match("GET", "/api/private/x").cache).toBe(false);
    expect(rules.match("GET", "/api/x").cache).toEqual({
      maxAge: 60,
      swr: true,
    });
  });

  test("method-scoped shorthands layer over path shorthands", () => {
    const rules = compileRouteRules({
      "/x/**": { cache: 10 },
      "GET /x/**": { cache: { tags: ["g"] } },
    });
    expect(rules.match("GET", "/x/1").cache).toEqual({
      maxAge: 10,
      tags: ["g"],
    });
  });
});

describe("cacheRuleOf with shorthands", () => {
  test("sees the normalized cache", () => {
    expect(cacheRuleOf({ cache: 60 })).toEqual({ maxAge: 60 });
    expect(cacheRuleOf({ isr: 60 })).toEqual({ maxAge: 60, swr: true });
    expect(cacheRuleOf({ static: true })).toEqual({
      maxAge: STATIC_MAX_AGE,
    });
  });

  test("false wins over an isr shorthand", () => {
    expect(cacheRuleOf({ isr: 60, cache: false })).toBe(false);
  });
});

describe("resolveRouteRules shorthand precedence", () => {
  test("inline cache: false resets a config isr", () => {
    installRouteRules({ "/api/**": { isr: 60 } });
    const rules = resolveRouteRules(
      testAppContext(),
      { cache: false },
      new Request("http://localhost/api/x")
    );
    expect(rules.cache).toBe(false);
  });

  test("inline object overrides config shorthand fields", () => {
    installRouteRules({
      "/api/**": { isr: 60, cache: { tags: ["api"] } },
    });
    const rules = resolveRouteRules(
      testAppContext(),
      { cache: { maxAge: 5 } },
      new Request("http://localhost/api/x")
    );
    expect(rules.cache).toEqual({ maxAge: 5, swr: true, tags: ["api"] });
  });

  test("inline numeric shorthand overrides config maxAge", () => {
    installRouteRules({
      "/api/**": { isr: 60, cache: { tags: ["api"] } },
    });
    const rules = resolveRouteRules(
      testAppContext(),
      { cache: 10 },
      new Request("http://localhost/api/x")
    );
    expect(rules.cache).toEqual({ maxAge: 10, swr: true, tags: ["api"] });
  });
});
