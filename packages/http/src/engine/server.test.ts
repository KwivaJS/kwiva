// Kernel: match + dispatch, 405, HEAD, OPTIONS preflight, WS upgrade.

import { afterEach, describe, expect, test } from "bun:test";

import { createAppContext, createLogger } from "@kwivajs/core";
import * as v from "valibot";

import { defineController } from "../controller/define-controller";
import { cors } from "../middleware/cors";
import { defineMiddleware } from "../middleware/define-middleware";
import { DEFAULT_SERVER_CONFIG, setServerConfig } from "../server/options";
import { createKernel, type KernelServer } from "./server";

const app = createAppContext(
  {} as never,
  {},
  {},
  {},
  {},
  createLogger({ level: "error" })
);

function boot(setup: Parameters<typeof defineController>[0]["routes"]) {
  const kernel = createKernel();
  kernel.addRoutes(defineController({ routes: setup }).routes, app);
  return kernel;
}

interface UpgradeCall {
  request: Request;
  options?: { data?: unknown };
}

function fakeServer(): { server: KernelServer; upgrades: UpgradeCall[] } {
  const upgrades: UpgradeCall[] = [];
  return {
    upgrades,
    server: {
      requestIP: () => ({ address: "192.0.2.77" }),
      upgrade: (request, options) => {
        upgrades.push({ request, options });
        return true;
      },
    },
  };
}

afterEach(() => setServerConfig(DEFAULT_SERVER_CONFIG));

describe("kernel dispatch", () => {
  test("static and dynamic routes serve through one path", async () => {
    const kernel = boot((api) => {
      api.get("/", (ctx) => ctx.text("pong"));
      api.get("/id/:id", (ctx) => ctx.text(`id=${ctx.params.id}`));
    });
    const ping = await kernel.handle(new Request("http://localhost/"));
    expect(await ping?.text()).toBe("pong");
    const param = await kernel.handle(new Request("http://localhost/id/7"));
    expect(await param?.text()).toBe("id=7");
  });

  test("peer address comes from the Bun server unless trustProxy", async () => {
    setServerConfig({ trustProxy: false });
    const kernel = boot((api) => api.get("/ip", (ctx) => ctx.text(ctx.ip)));
    const { server } = fakeServer();
    const res = await kernel.handle(
      new Request("http://localhost/ip", {
        headers: { "x-forwarded-for": "203.0.113.9" },
      }),
      server
    );
    expect(await res?.text()).toBe("192.0.2.77");
  });

  test("trustProxy honors x-forwarded-for at the HTTP level", async () => {
    setServerConfig({ trustProxy: true });
    const kernel = boot((api) => api.get("/ip", (ctx) => ctx.text(ctx.ip)));
    const { server } = fakeServer();
    const forwarded = await kernel.handle(
      new Request("http://localhost/ip", {
        headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
      }),
      server
    );
    // The first hop is the client; later entries are intermediate proxies.
    expect(await forwarded?.text()).toBe("203.0.113.9");
    const real = await kernel.handle(
      new Request("http://localhost/ip", {
        headers: { "x-real-ip": "198.51.100.4" },
      }),
      server
    );
    expect(await real?.text()).toBe("198.51.100.4");
    const peer = await kernel.handle(
      new Request("http://localhost/ip"),
      server
    );
    expect(await peer?.text()).toBe("192.0.2.77");
  });

  test("miss returns undefined; the fallback runs instead", async () => {
    const kernel = boot((api) => api.get("/known", () => "ok"));
    expect(
      await kernel.handle(new Request("http://localhost/nope"))
    ).toBeUndefined();
    const res = await kernel.handle(
      new Request("http://localhost/nope"),
      null,
      () => new Response("fallback", { status: 404 })
    );
    expect(res?.status).toBe(404);
    expect(await res?.text()).toBe("fallback");
  });

  test("405 carries Allow (HEAD mirrors GET)", async () => {
    const kernel = boot((api) => {
      api.get("/posts", () => "list");
      api.post("/posts", () => "create");
    });
    const res = await kernel.handle(
      new Request("http://localhost/posts", { method: "DELETE" })
    );
    expect(res?.status).toBe(405);
    expect(res?.headers.get("allow")).toBe("GET, HEAD, POST");
  });

  test("405 on a dynamic path lists the methods registered there", async () => {
    const kernel = boot((api) => {
      api.get("/users/:id", () => "one");
      api.post("/users/:id", () => "create");
    });
    const res = await kernel.handle(
      new Request("http://localhost/users/7", { method: "DELETE" })
    );
    expect(res?.status).toBe(405);
    expect(res?.headers.get("allow")).toBe("GET, HEAD, POST");
  });

  test("HEAD falls back to GET without a body", async () => {
    const kernel = boot((api) => api.get("/x", (ctx) => ctx.text("hello")));
    const res = await kernel.handle(
      new Request("http://localhost/x", { method: "HEAD" })
    );
    expect(res?.status).toBe(200);
    expect(res?.headers.get("content-type")).toContain("text/plain");
    expect(await res?.text()).toBe("");
  });

  test("HEAD falls back to a dynamic GET route", async () => {
    const kernel = boot((api) =>
      api.get("/users/:id", (ctx) => ctx.text(`id=${ctx.params.id}`))
    );
    const res = await kernel.handle(
      new Request("http://localhost/users/9", { method: "HEAD" })
    );
    expect(res?.status).toBe(200);
    expect(await res?.text()).toBe("");
  });

  test("raw mounts win over a catch-all but lose to a specific route", async () => {
    const kernel = boot((api) => {
      api.get("/*", () => "page");
      api.get("/assets/manifest.json", () => "manifest");
    });
    kernel.addRaw("/assets", () => new Response("raw"));
    const raw = await kernel.handle(
      new Request("http://localhost/assets/app.js")
    );
    expect(await raw?.text()).toBe("raw");
    const specific = await kernel.handle(
      new Request("http://localhost/assets/manifest.json")
    );
    expect(await specific?.text()).toBe("manifest");
    const page = await kernel.handle(new Request("http://localhost/other"));
    expect(await page?.text()).toBe("page");
  });

  test("raw mounts answer every method", async () => {
    const kernel = boot((api) => api.get("/x", () => "route"));
    kernel.addRaw("/auth", (request) => new Response(`raw ${request.method}`));
    for (const method of ["GET", "POST", "DELETE"]) {
      const res = await kernel.handle(
        new Request("http://localhost/auth/session", { method })
      );
      expect(await res?.text()).toBe(`raw ${method}`);
    }
  });

  test("OPTIONS preflight reuses the route chain when CORS is present", async () => {
    const kernel = boot((api) => {
      api.get("/cors", {
        middleware: [cors({ origin: "https://app.test", maxAge: 60 })],
        handler: () => "ok",
      });
      api.get("/plain", () => "ok");
    });
    const preflight = await kernel.handle(
      new Request("http://localhost/cors", {
        method: "OPTIONS",
        headers: { origin: "https://app.test" },
      })
    );
    expect(preflight?.status).toBe(204);
    expect(preflight?.headers.get("access-control-allow-origin")).toBe(
      "https://app.test"
    );
    expect(preflight?.headers.get("access-control-max-age")).toBe("60");
    // No CORS middleware: ordinary 405.
    const plain = await kernel.handle(
      new Request("http://localhost/plain", { method: "OPTIONS" })
    );
    expect(plain?.status).toBe(405);
  });

  test("OPTIONS preflight works on a dynamic route", async () => {
    const kernel = boot((api) => {
      api.post("/items/:id", {
        middleware: [cors({ origin: "https://app.test" })],
        handler: () => "ok",
      });
    });
    const preflight = await kernel.handle(
      new Request("http://localhost/items/7", {
        method: "OPTIONS",
        headers: { origin: "https://app.test" },
      })
    );
    expect(preflight?.status).toBe(204);
    expect(preflight?.headers.get("access-control-allow-origin")).toBe(
      "https://app.test"
    );
  });
});

describe("WebSocket upgrade", () => {
  const upgradeRequest = (path: string): Request =>
    new Request(`http://localhost${path}`, {
      headers: { upgrade: "websocket", connection: "upgrade" },
    });

  test("a matching WS route runs the pipeline then upgrades", async () => {
    const kernel = boot((api) => {
      api.ws("/ws", {
        handler: async function* () {
          yield 1;
        },
      });
    });
    const { server, upgrades } = fakeServer();
    const res = await kernel.handle(upgradeRequest("/ws"), server);
    expect(res).toBeUndefined();
    expect(upgrades).toHaveLength(1);
    const data = upgrades[0]?.options?.data as {
      kwiva?: { request: Request };
      route?: { fullPath: string };
    };
    expect(data.kwiva?.request).toBeInstanceOf(Request);
    expect(data.route?.fullPath).toBe("/ws");
  });

  test("middleware rejection returns the error contract, no upgrade", async () => {
    const kernel = boot((api) => {
      api.ws("/secret", {
        middleware: [
          defineMiddleware(() =>
            Response.json(
              { error: { code: "UNAUTHORIZED", message: "no session" } },
              { status: 401 }
            )
          ),
        ],
        handler: async function* () {
          yield 1;
        },
      });
    });
    const { server, upgrades } = fakeServer();
    const res = await kernel.handle(upgradeRequest("/secret"), server);
    expect(res?.status).toBe(401);
    expect(upgrades).toHaveLength(0);
  });

  test("a refused upgrade keeps the contract", async () => {
    const kernel = boot((api) => {
      api.ws("/ws", {
        handler: async function* () {
          yield 1;
        },
      });
    });
    const refusing: KernelServer = {
      requestIP: () => null,
      upgrade: () => false,
    };
    const res = await kernel.handle(upgradeRequest("/ws"), refusing);
    expect(res?.status).toBe(500);
  });

  test("upgrade input validation rejects before upgrading", async () => {
    const kernel = boot((api) => {
      api.ws("/feed", {
        input: v.object({ query: v.object({ token: v.string() }) }) as never,
        handler: async function* () {
          yield 1;
        },
      });
    });
    const { server, upgrades } = fakeServer();
    const res = await kernel.handle(upgradeRequest("/feed"), server);
    expect(res?.status).toBe(422);
    expect(upgrades).toHaveLength(0);
  });
});
