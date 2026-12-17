// Route rules — application order (cors → headers → redirect → proxy) and
// the before-handle integration that attaches merged rules to the ctx.

import { describe, expect, test } from "bun:test";
import { createAppContext, createLogger } from "@kwivajs/core";

import { defineController } from "../../controller/define-controller";
import { compileBeforeHandle } from "../../pipeline/before-handle";
import { buildCtx, getKwiva } from "../../pipeline/context";
import { stagedHeaders } from "../../pipeline/headers";
import { applyRouteRulePrePass } from "./apply";
import { installRouteRules, resetRouteRules } from "./resolve";
import { routeRulesFor } from "./accessor";
import { proxyTarget } from "./proxy";
import { createServer } from "../../server/server";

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

function makeCtx(url: string, init?: RequestInit) {
  const app = testAppContext();
  const request = new Request(url, init);
  return buildCtx({ request }, app, { params: {}, query: {}, body: undefined });
}

describe("applyRouteRulePrePass", () => {
  test("stages headers and CORS before the handler", async () => {
    const ctx = makeCtx("http://localhost/api/x", {
      headers: { origin: "https://app.test" },
    });
    const response = await applyRouteRulePrePass(ctx, {
      headers: { "x-rule": "yes" },
      cors: { origin: ["https://app.test"] },
    });
    expect(response).toBeUndefined();
    const staged = stagedHeaders(ctx);
    expect(staged?.get("x-rule")).toBe("yes");
    expect(staged?.get("access-control-allow-origin")).toBe("https://app.test");
  });

  test("redirect short-circuits with the configured status", async () => {
    const ctx = makeCtx("http://localhost/old");
    const response = await applyRouteRulePrePass(ctx, {
      redirect: { to: "/new", status: 308 },
    });
    expect(response?.status).toBe(308);
    expect(response?.headers.get("location")).toBe("/new");
  });

  test("redirect wins over proxy (documented order)", async () => {
    const ctx = makeCtx("http://localhost/both");
    const response = await applyRouteRulePrePass(ctx, {
      redirect: "/elsewhere",
      proxy: "http://127.0.0.1:1/never",
    });
    expect(response?.status).toBe(302);
    expect(response?.headers.get("location")).toBe("/elsewhere");
  });

  test("OPTIONS preflight returns 204", async () => {
    const ctx = makeCtx("http://localhost/api/x", {
      method: "OPTIONS",
      headers: { origin: "https://app.test" },
    });
    const response = await applyRouteRulePrePass(ctx, { cors: true });
    expect(response?.status).toBe(204);
    const staged = stagedHeaders(ctx);
    expect(staged?.get("access-control-allow-methods")).toContain("GET");
  });

  test("proxy relays an upstream response", async () => {
    const upstream = createServer({ port: 0 });
    upstream.mountFetch("/upstream", (request) =>
      Response.json({
        path: new URL(request.url).pathname,
        search: new URL(request.url).search,
        method: request.method,
      })
    );
    await upstream.start(0);
    try {
      const ctx = makeCtx("http://localhost:9999/api/thing?x=1");
      const response = await applyRouteRulePrePass(ctx, {
        proxy: `${upstream.url}/upstream`,
      });
      expect(response?.status).toBe(200);
      expect(await response?.json()).toEqual({
        path: "/upstream/api/thing",
        search: "?x=1",
        method: "GET",
      });
    } finally {
      await upstream.stop();
    }
  });
});

describe("proxyTarget", () => {
  const request = new URL("http://app.test/api/users?page=2");

  test("appends the request path to a target base", () => {
    expect(proxyTarget("http://up.test", request).toString()).toBe(
      "http://up.test/api/users?page=2"
    );
  });

  test("replaces ** with the request path", () => {
    expect(proxyTarget("http://up.test/v1/**", request).toString()).toBe(
      "http://up.test/v1/api/users?page=2"
    );
  });

  test("resolves a relative target against the request origin", () => {
    expect(proxyTarget("/internal", request).toString()).toBe(
      "http://app.test/internal/api/users?page=2"
    );
  });
});

describe("before-handle integration", () => {
  test("resolves, attaches and applies rules for a route", async () => {
    installRouteRules({
      "/ruled": { headers: { "x-rule": "yes" } },
    });
    try {
      const controller = defineController({
        routes: (api) => {
          api.get("/ruled", () => "ok");
        },
      });
      const app = testAppContext();
      const before = compileBeforeHandle(controller.routes[0]!, app, undefined);
      const engineCtx: Record<string, unknown> = {
        request: new Request("http://localhost/ruled"),
      };
      expect(await before(engineCtx)).toBeUndefined();
      const ctx = getKwiva(engineCtx);
      expect(routeRulesFor(ctx)).toEqual({ headers: { "x-rule": "yes" } });
      expect(stagedHeaders(ctx)?.get("x-rule")).toBe("yes");
    } finally {
      resetRouteRules();
    }
  });

  test("a redirect rule short-circuits the pipeline", async () => {
    installRouteRules({ "/go": { redirect: "/there" } });
    try {
      const controller = defineController({
        routes: (api) => {
          api.get("/go", () => "unreachable");
        },
      });
      const app = testAppContext();
      const before = compileBeforeHandle(controller.routes[0]!, app, undefined);
      const response = await before({
        request: new Request("http://localhost/go"),
      });
      expect(response).toBeInstanceOf(Response);
      expect((response as Response).status).toBe(302);
      expect((response as Response).headers.get("location")).toBe("/there");
    } finally {
      resetRouteRules();
    }
  });
});
