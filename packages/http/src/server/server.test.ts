import { describe, expect, test } from "bun:test";
import { Elysia } from "elysia";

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
});
