import { describe, expect, test } from "bun:test";
import { Elysia } from "elysia";
import { createAppContext, createLogger } from "@kwiva/core";

import { defineController } from "../controller/define-controller";
import { buildCtx } from "../pipeline/context";
import { bootApp } from "./boot";
import { createServer } from "./server";

describe("createServer", () => {
  test("serves a mounted route through handle()", async () => {
    const server = createServer();
    server.mount(new Elysia().get("/ping", () => ({ pong: true })));
    const res = await server.handle(new Request("http://localhost/ping"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ pong: true });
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
    server.mount(
      new Elysia().post("/echo", ({ body }) => ({ received: body }))
    );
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

  test("a thrown Response passes through onError unchanged", async () => {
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
    const appCtx = createAppContext(
      {} as never,
      {},
      {},
      {},
      {},
      createLogger({ level: "error" })
    );
    const server = createServer();
    bootApp(server, {
      appCtx,
      controllers: [{ name: "ErrorController", controller }],
    });
    const res = await server.handle(new Request("http://localhost/custom-404"));
    expect(res.status).toBe(404);
    expect(res.headers.get("x-custom")).toBe("kept");
    expect(await res.text()).toBe("custom missing");
  });

  test("shutdown drains pending waitUntil work", async () => {
    const appCtx = createAppContext(
      {} as never,
      {},
      {},
      {},
      {},
      createLogger({ level: "error" })
    );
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
