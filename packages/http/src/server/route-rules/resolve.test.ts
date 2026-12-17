// Route rules — resolution precedence: config section → inline route options.

import { afterEach, describe, expect, test } from "bun:test";
import { createAppContext, createLogger } from "@kwivajs/core";

import {
  installRouteRules,
  perRouteRules,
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

describe("resolveRouteRules", () => {
  test("matches the app config section by request method and path", () => {
    const app = testAppContext({
      routes: {
        "/api/**": { headers: { "x-scope": "api" } },
        "POST /api/**": { headers: { "x-method": "post" } },
      },
    });
    const request = new Request("http://localhost/api/items", {
      method: "POST",
    });
    expect(resolveRouteRules(app, {}, request).headers).toEqual({
      "x-scope": "api",
      "x-method": "post",
    });
  });

  test("the app section wins over an installed map", () => {
    installRouteRules({ "/api/**": { headers: { "x-source": "installed" } } });
    const app = testAppContext({
      routes: { "/api/**": { headers: { "x-source": "config" } } },
    });
    const rules = resolveRouteRules(
      app,
      {},
      new Request("http://localhost/api/x")
    );
    expect(rules.headers).toEqual({ "x-source": "config" });
  });

  test("inline route options override config rules", () => {
    installRouteRules({
      "/api/**": { headers: { "x-a": "1" }, cache: { maxAge: 5 } },
    });
    const app = testAppContext();
    const route = { headers: { "x-a": "2" }, cache: false };
    const rules = resolveRouteRules(
      app,
      route,
      new Request("http://localhost/api/x")
    );
    expect(rules.headers).toEqual({ "x-a": "2" });
    expect(rules.cache).toBe(false);
  });

  test("perRouteRules keeps absent keys absent", () => {
    expect(perRouteRules({ headers: { a: "1" } })).toEqual({
      headers: { a: "1" },
    });
  });
});
