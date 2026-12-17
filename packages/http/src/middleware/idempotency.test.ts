// Idempotency-Key middleware: replay, in-flight conflict, fingerprint
// mismatch, expiry, actor isolation and concurrent duplicates (W4-03,
// ADR-0145).

import { beforeEach, describe, expect, test } from "bun:test";
import { createAppContext, createLogger, resetCache } from "@kwivajs/core";

import { defineController } from "../controller/define-controller";
import type { HttpContext } from "../pipeline/context";
import type { Middleware } from "./define-middleware";
import { idempotency, type IdempotencyOptions } from "./idempotency";
import { bootApp } from "../server/boot";
import { createServer } from "../server/server";

beforeEach(() => resetCache());

function appContext() {
  return createAppContext(
    {} as never,
    {},
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

/** Actor middleware: `x-actor` selects `ctx.user`, like auth would. */
const actor: Middleware = {
  step: (ctx, next) => {
    const id = ctx.headers["x-actor"];
    if (id !== undefined) ctx.user = { id };
    return next();
  },
};

function serve(
  handler: (ctx: HttpContext) => unknown,
  options: IdempotencyOptions = {}
) {
  const controller = defineController({
    routes: (api) => {
      api.post("/orders", {
        middleware: [actor, idempotency(options)],
        handler,
      });
    },
  });
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx: appContext(),
    controllers: [{ name: "OrderController", controller }],
  });
  return server;
}

const post = (headers: Record<string, string> = {}, body = '{"amount":1}') =>
  new Request("http://localhost/orders", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe("idempotency", () => {
  test("replays the stored response for the same key and fingerprint", async () => {
    let calls = 0;
    const server = serve(() => ({ id: ++calls }));
    const headers = { "idempotency-key": "order-1" };

    const first = await server.handle(post(headers));
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ id: 1 });

    const second = await server.handle(post(headers));
    expect(second.status).toBe(200);
    expect(second.headers.get("idempotency-replayed")).toBe("true");
    expect(await second.json()).toEqual({ id: 1 });
    expect(calls).toBe(1);
  });

  test("answers 409 while the first request is in flight", async () => {
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    let entered!: () => void;
    const started = new Promise<void>((done) => (entered = done));
    const server = serve(async () => {
      entered();
      await gate;
      return { ok: true };
    });
    const headers = { "idempotency-key": "order-flight" };

    const first = server.handle(post(headers));
    await started;
    const second = await server.handle(post(headers));
    expect(second.status).toBe(409);
    release();
    expect((await first).status).toBe(200);
  });

  test("answers 422 when the key is reused with a different body", async () => {
    const server = serve(() => ({ ok: true }));
    const headers = { "idempotency-key": "order-mismatch" };
    expect((await server.handle(post(headers, '{"amount":1}'))).status).toBe(
      200
    );
    const mismatch = await server.handle(post(headers, '{"amount":2}'));
    expect(mismatch.status).toBe(422);
    const body = (await mismatch.json()) as { error: { code: string } };
    expect(body.error.code).toBe("VALIDATION");
  });

  test("expired records run the handler again", async () => {
    let calls = 0;
    const server = serve(() => ({ id: ++calls }), { ttl: 25 });
    const headers = { "idempotency-key": "order-expiry" };
    expect((await server.handle(post(headers))).status).toBe(200);
    await sleep(40);
    const again = await server.handle(post(headers));
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ id: 2 });
    expect(calls).toBe(2);
  });

  test("actors are isolated even with the same key", async () => {
    let calls = 0;
    const server = serve(() => ({ id: ++calls }));
    const key = { "idempotency-key": "shared-key" };
    const a = await server.handle(post({ ...key, "x-actor": "alice" }));
    const b = await server.handle(post({ ...key, "x-actor": "bob" }));
    expect(await a.json()).toEqual({ id: 1 });
    expect(await b.json()).toEqual({ id: 2 });
    expect(calls).toBe(2);
  });

  test("concurrent duplicates wait and replay instead of double-running", async () => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    let entered!: () => void;
    const started = new Promise<void>((done) => (entered = done));
    const server = serve(
      async () => {
        calls += 1;
        entered();
        await gate;
        return { ok: true };
      },
      { waitMs: 500 }
    );
    const headers = { "idempotency-key": "order-concurrent" };

    const first = server.handle(post(headers));
    await started;
    const second = server.handle(post(headers));
    release();
    const [firstRes, secondRes] = await Promise.all([first, second]);
    expect(firstRes.status).toBe(200);
    expect(secondRes.status).toBe(200);
    expect(secondRes.headers.get("idempotency-replayed")).toBe("true");
    expect(calls).toBe(1);
  });

  test("responses with Set-Cookie are not replayed", async () => {
    let calls = 0;
    const server = serve((ctx) => {
      calls += 1;
      ctx.header("Set-Cookie", "session=one; Path=/");
      return { id: calls };
    });
    const headers = { "idempotency-key": "order-cookie" };
    expect((await server.handle(post(headers))).status).toBe(200);
    const second = await server.handle(post(headers));
    expect(second.headers.get("idempotency-replayed")).toBeNull();
    expect(calls).toBe(2);
  });
});
