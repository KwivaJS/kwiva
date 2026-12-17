import { describe, expect, test } from "bun:test";
import { createAppContext, createLogger } from "@kwivajs/core";

import { defineController } from "../controller/define-controller";
import { buildCtx } from "../pipeline/context";
import { bootApp } from "./boot";
import { createServer } from "./server";

function testAppContext() {
  return createAppContext(
    {} as never,
    {},
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

describe("createServer", () => {
  test("mountFetch serves a handler under a prefix", async () => {
    const server = createServer();
    server.mountFetch(
      "/auth",
      (request) => new Response(`auth:${new URL(request.url).pathname}`)
    );
    const hit = await server.handle(
      new Request("http://localhost/auth/session")
    );
    expect(hit.status).toBe(200);
    expect(await hit.text()).toBe("auth:/auth/session");
    // Prefix matching is per segment: /author is not under /auth.
    const miss = await server.handle(new Request("http://localhost/author"));
    expect(miss.status).toBe(404);
    expect(await miss.json()).toEqual({
      error: { code: "NOT_FOUND", message: "Not found" },
    });
  });

  test("mountFetch hands the original request to the handler", async () => {
    const server = createServer();
    let received: Request | undefined;
    server.mountFetch("/hook", (request) => {
      received = request;
      return new Response("ok");
    });
    const request = new Request("http://localhost/hook/deep?x=1", {
      method: "POST",
      headers: { "x-probe": "kept" },
      body: "payload",
    });
    const res = await server.handle(request);
    expect(res.status).toBe(200);
    expect(received).toBe(request);
    expect(received?.method).toBe("POST");
    expect(received?.headers.get("x-probe")).toBe("kept");
    expect(await received?.text()).toBe("payload");
  });

  test("mountFetch loses to a specific route and wins over a page wildcard", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/*", (ctx) => ctx.text("page"));
        api.get("/assets/manifest.json", (ctx) => ctx.text("manifest"));
      },
    });
    const server = createServer();
    bootApp(server, {
      appCtx: testAppContext(),
      controllers: [{ name: "AssetsController", controller }],
    });
    server.mountFetch("/assets", () => new Response("raw"));
    const raw = await server.handle(
      new Request("http://localhost/assets/app.js")
    );
    expect(await raw.text()).toBe("raw");
    const specific = await server.handle(
      new Request("http://localhost/assets/manifest.json")
    );
    expect(await specific.text()).toBe("manifest");
    const page = await server.handle(new Request("http://localhost/other"));
    expect(await page.text()).toBe("page");
  });

  test("mountFetch error responses pass through untouched", async () => {
    const server = createServer();
    server.mountFetch("/fail", () =>
      Response.json(
        { error: { code: "UNAUTHORIZED", message: "no session" } },
        { status: 401, headers: { "x-raw": "kept" } }
      )
    );
    const res = await server.handle(
      new Request("http://localhost/fail/session")
    );
    expect(res.status).toBe(401);
    expect(res.headers.get("x-raw")).toBe("kept");
    expect(await res.json()).toEqual({
      error: { code: "UNAUTHORIZED", message: "no session" },
    });
  });

  test("start/stop lifecycle on an ephemeral port", async () => {
    const server = createServer({ port: 0 });
    await server.start(0);
    expect(server.url.startsWith("http://localhost:")).toBe(true);
    const res = await fetch(`${server.url}/missing`);
    expect(res.status).toBe(404);
    await res.arrayBuffer().catch(() => undefined);
    await server.stop();
  });

  test("applies listen limits such as maxRequestBodySize", async () => {
    const server = createServer({ port: 0, maxRequestBodySize: 64 });
    server.mountFetch("/echo", async (request) => {
      const body = await request.text();
      return new Response(`received:${body.length}`);
    });
    await server.start(0);
    try {
      const ok = await fetch(`${server.url}/echo`, {
        method: "POST",
        body: "x".repeat(32),
      });
      expect(ok.status).toBe(200);
      await ok.arrayBuffer().catch(() => undefined);
      const tooBig = await fetch(`${server.url}/echo`, {
        method: "POST",
        body: "x".repeat(1024),
      });
      expect(tooBig.status).toBe(413);
      await tooBig.arrayBuffer().catch(() => undefined);
    } finally {
      await server.stop();
    }
  });

  test("a thrown Response passes through unchanged", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/custom-404", () => {
          throw new Response("custom missing", {
            status: 404,
            headers: { "x-custom": "kept" },
          });
        });
      },
    });
    const server = createServer();
    bootApp(server, {
      appCtx: testAppContext(),
      controllers: [{ name: "ErrorController", controller }],
    });
    const res = await server.handle(new Request("http://localhost/custom-404"));
    expect(res.status).toBe(404);
    expect(res.headers.get("x-custom")).toBe("kept");
    expect(await res.text()).toBe("custom missing");
  });

  test("shutdown drains pending waitUntil work", async () => {
    const appCtx = testAppContext();
    const ctx = buildCtx(
      { request: new Request("http://localhost/") },
      appCtx,
      { params: {}, query: {}, body: undefined }
    );
    let finished = false;
    ctx.waitUntil(
      new Promise<void>((resolve) => {
        setTimeout(() => {
          finished = true;
          resolve();
        }, 20);
      })
    );
    const server = createServer();
    await server.shutdown();
    expect(finished).toBe(true);
  });
});

describe("request fallback", () => {
  test("serves unmatched paths through setFallback", async () => {
    const server = createServer();
    server.setFallback(
      (request) => new Response(`proxy:${new URL(request.url).pathname}`)
    );
    const res = await server.handle(new Request("http://localhost/elsewhere"));
    expect(await res.text()).toBe("proxy:/elsewhere");
  });

  test("matched routes and 405 bypass the fallback", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/known", () => "ok");
      },
    });
    const server = createServer();
    bootApp(server, {
      appCtx: testAppContext(),
      controllers: [{ name: "KnownController", controller }],
    });
    let calls = 0;
    server.setFallback(() => {
      calls += 1;
      return new Response("proxy");
    });
    const matched = await server.handle(new Request("http://localhost/known"));
    expect(await matched.text()).toBe("ok");
    const wrongMethod = await server.handle(
      new Request("http://localhost/known", { method: "DELETE" })
    );
    expect(wrongMethod.status).toBe(405);
    expect(calls).toBe(0);
    const missed = await server.handle(new Request("http://localhost/missing"));
    expect(await missed.text()).toBe("proxy");
    expect(calls).toBe(1);
  });

  test("bootApp installs BootOptions.fallback", async () => {
    const server = createServer();
    bootApp(server, {
      appCtx: testAppContext(),
      fallback: () => new Response("booted"),
    });
    const res = await server.handle(new Request("http://localhost/nope"));
    expect(await res.text()).toBe("booted");
  });

  test("the fallback applies to the listening server too", async () => {
    const server = createServer({ port: 0 });
    server.setFallback(() => new Response("proxied", { status: 418 }));
    await server.start(0);
    try {
      const res = await fetch(`${server.url}/missing`);
      expect(res.status).toBe(418);
      expect(await res.text()).toBe("proxied");
    } finally {
      await server.stop();
    }
  });
});
