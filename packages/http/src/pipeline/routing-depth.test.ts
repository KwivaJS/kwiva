// Routing + middleware depth — route model binding, grouped routes, named-route
// URL generation, response headers, CORS, CSRF, rate limiting, and the
// req/res helpers on `ctx`.

import { afterEach, describe, expect, test } from "bun:test";

import { createAppContext, createLogger } from "@kwivajs/core";

import {
  bindRouteIds,
  cors,
  csrf,
  defineController,
  defineMiddleware,
  rateLimit,
  resetRateLimits,
  routeUrl,
  type Middleware,
} from "../index";
import { assembleManifest } from "../manifest";
import { bootApp } from "../server/boot";
import { createServer } from "../server/server";

interface User {
  id: string;
  name: string;
}

const users: User[] = [
  { id: "1", name: "Ada" },
  { id: "2", name: "Grace" },
];

const UserModel = {
  find: async (id: string): Promise<User | null> =>
    users.find((user) => user.id === id) ?? null,
};

const anyModel = {
  find: async (id: string): Promise<{ id: string } | null> =>
    id === "missing" ? null : { id },
};

function testApp() {
  return createAppContext(
    { app: { name: "kwiva" } } as never,
    {},
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

const tenantMiddleware = defineMiddleware((ctx, next) => {
  Object.assign(ctx.store, { tenant: "acme" });
  return next();
});

function boot(
  controller: ReturnType<typeof defineController>,
  groups?: Record<string, Middleware[]>
) {
  const server = createServer({ port: 0 });
  const manifest = bootApp(server, {
    appCtx: testApp(),
    controllers: [{ name: "DepthController", controller }],
    ...(groups !== undefined ? { middlewareGroups: groups } : {}),
  });
  return { server, manifest };
}

describe("route model binding", () => {
  const controller = defineController({
    routes: (api) => {
      api.get("/users/:user", {
        bind: { user: UserModel },
        handler: (ctx) => ({
          bound: ctx.bound.user,
          tenant: ctx.store.tenant,
          raw: ctx.params.user,
        }),
      });
    },
    middleware: [tenantMiddleware],
  });

  test("binds the record before the handler (after middleware)", async () => {
    const { server } = boot(controller);
    const res = await server.handle(new Request("http://localhost/users/1"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      bound: { id: "1", name: "Ada" },
      tenant: "acme",
      raw: "1",
    });
  });

  test("missing record maps to 404", async () => {
    const { server } = boot(controller);
    const res = await server.handle(new Request("http://localhost/users/9"));
    expect(res.status).toBe(404);
  });
});

describe("route groups + named routes", () => {
  const controller = defineController({
    prefix: "/api",
    routes: (api) => {
      api.group(
        { prefix: "/admin", name: "admin", middleware: [tenantMiddleware] },
        (admin) => {
          admin.get("/users/:user", (ctx) => ({ name: ctx.params.user }));
        }
      );
      api.get("/health", { handler: () => ({ ok: true }), name: "health" });
    },
  });

  test("group prefixes the path and applies middleware", async () => {
    const { server } = boot(controller);
    const res = await server.handle(
      new Request("http://localhost/api/admin/users/ada")
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ name: "ada" });
  });

  test("group name prefixes route ids; explicit names override", () => {
    const routes = bindRouteIds("DepthController", controller);
    expect(routes.map((route) => route.routeId)).toEqual([
      "admin.DepthController.get",
      "health",
    ]);
  });

  test("routeUrl fills params, leftover query, and origin", () => {
    const manifest = assembleManifest([
      bindRouteIds("DepthController", controller),
    ]);
    expect(
      routeUrl(manifest, "admin.DepthController.get", { user: "ada", page: 2 })
    ).toBe("/api/admin/users/ada?page=2");
    expect(
      routeUrl(manifest, "health", {}, { origin: "https://x.test/" })
    ).toBe("https://x.test/api/health");
    expect(() => routeUrl(manifest, "nope")).toThrow(/unknown route/);
  });

  test("string middleware refs resolve through app-level groups", async () => {
    const grouped = defineController({
      middleware: ["tenant"],
      routes: (api) => {
        api.get("/t", (ctx) => ({ tenant: ctx.store.tenant }));
      },
    });
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: testApp(),
      controllers: [{ name: "DepthController", controller: grouped }],
      middlewareGroups: { tenant: [tenantMiddleware] },
    });
    const res = await server.handle(new Request("http://localhost/t"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ tenant: "acme" });
  });

  test("controller-declared middleware groups expand at definition", async () => {
    const grouped = defineController({
      middleware: ["tenant"],
      middlewareGroups: { tenant: [tenantMiddleware] },
      routes: (api) => {
        api.get("/ct", (ctx) => ({ tenant: ctx.store.tenant }));
      },
    });
    const { server } = boot(grouped);
    const res = await server.handle(new Request("http://localhost/ct"));
    expect(await res.json()).toEqual({ tenant: "acme" });
  });
});

describe("request/response helpers + CORS", () => {
  test("ctx.header stages headers on JSON responses", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/json", (ctx) => {
          ctx.header("x-custom", "yes");
          return ctx.json({ ok: true }, { status: 201 });
        });
        api.get("/empty", (ctx) => {
          ctx.setHeaders({ "x-b": "2" });
          return ctx.noContent();
        });
        api.get("/text", (ctx) => ctx.text("hi"));
      },
    });
    const { server } = boot(controller);
    const json = await server.handle(new Request("http://localhost/json"));
    expect(json.status).toBe(201);
    expect(json.headers.get("x-custom")).toBe("yes");
    expect(await json.json()).toEqual({ ok: true });

    const empty = await server.handle(new Request("http://localhost/empty"));
    expect(empty.status).toBe(204);
    expect(empty.headers.get("x-b")).toBe("2");

    const text = await server.handle(new Request("http://localhost/text"));
    expect(text.headers.get("content-type")).toContain("text/plain");
    expect(await text.text()).toBe("hi");
  });

  test("cors sets allow headers and short-circuits preflight", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/cors", {
          handler: (ctx) => ({ origin: ctx.headers.origin }),
          middleware: [
            cors({
              origin: ["https://app.test"],
              credentials: true,
              maxAge: 600,
            }),
          ],
        });
        api.post("/cors", {
          handler: () => ({ ok: true }),
          middleware: [cors({ origin: "https://app.test", maxAge: 600 })],
        });
      },
    });
    const { server } = boot(controller);
    const get = await server.handle(
      new Request("http://localhost/cors", {
        headers: { origin: "https://app.test" },
      })
    );
    expect(get.headers.get("access-control-allow-origin")).toBe(
      "https://app.test"
    );
    expect(get.headers.get("access-control-allow-credentials")).toBe("true");

    const preflight = await server.handle(
      new Request("http://localhost/cors", {
        method: "OPTIONS",
        headers: { origin: "https://app.test" },
      })
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-methods")).toContain(
      "POST"
    );
    expect(preflight.headers.get("access-control-max-age")).toBe("600");
  });
});

describe("CSRF + rate limit", () => {
  afterEach(() => resetRateLimits());

  test("csrf issues a cookie and rejects unsafe requests without it", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/form", {
          handler: () => ({ ok: true }),
          middleware: [csrf()],
        });
        api.post("/form", {
          handler: () => ({ ok: true }),
          middleware: [csrf()],
        });
        api.post("/hook", {
          handler: () => ({ ok: true }),
          middleware: [csrf({ exempt: ["/hook"] })],
        });
      },
    });
    const { server } = boot(controller);
    const issued = await server.handle(new Request("http://localhost/form"));
    const cookie = issued.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("csrf_token=");
    const token = cookie.split("csrf_token=")[1]!.split(";")[0]!;

    const ok = await server.handle(
      new Request("http://localhost/form", {
        method: "POST",
        headers: { cookie: `csrf_token=${token}`, "x-csrf-token": token },
      })
    );
    expect(ok.status).toBe(200);

    const rejected = await server.handle(
      new Request("http://localhost/form", {
        method: "POST",
        headers: { cookie: `csrf_token=${token}` },
      })
    );
    expect(rejected.status).toBe(403);

    const exempt = await server.handle(
      new Request("http://localhost/hook", { method: "POST" })
    );
    expect(exempt.status).toBe(200);
  });

  test("rate limit allows up to max then 429s with headers", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/limited", {
          handler: () => ({ ok: true }),
          middleware: [rateLimit({ max: 2, windowMs: 60_000 })],
        });
      },
    });
    const { server } = boot(controller);
    const first = await server.handle(
      new Request("http://localhost/limited", {
        headers: { "x-forwarded-for": "10.0.0.1" },
      })
    );
    expect(first.status).toBe(200);
    expect(first.headers.get("x-ratelimit-limit")).toBe("2");
    expect(first.headers.get("x-ratelimit-remaining")).toBe("1");

    await server.handle(
      new Request("http://localhost/limited", {
        headers: { "x-forwarded-for": "10.0.0.1" },
      })
    );
    const third = await server.handle(
      new Request("http://localhost/limited", {
        headers: { "x-forwarded-for": "10.0.0.1" },
      })
    );
    expect(third.status).toBe(429);
    expect(third.headers.get("retry-after")).toBeDefined();

    const other = await server.handle(
      new Request("http://localhost/limited", {
        headers: { "x-forwarded-for": "10.0.0.2" },
      })
    );
    expect(other.status).toBe(200);
  });

  test("anyModel binding helper is exercised", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/m/:id", {
          bind: { id: anyModel },
          handler: (ctx) => ({ bound: ctx.bound.id }),
        });
      },
    });
    const { server } = boot(controller);
    const ok = await server.handle(new Request("http://localhost/m/7"));
    expect(await ok.json()).toEqual({ bound: { id: "7" } });
    const missing = await server.handle(
      new Request("http://localhost/m/missing")
    );
    expect(missing.status).toBe(404);
  });
});
