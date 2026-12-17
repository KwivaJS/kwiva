// Dev proxy: origin rewrite, request forwarding, response relaying.

import { describe, expect, test } from "bun:test";

import { createDevProxy } from "./dev-proxy";

describe("createDevProxy", () => {
  test("rewrites the origin and preserves path, query, method, body and headers", async () => {
    let captured: Request | undefined;
    let capturedBody = "";
    const proxy = createDevProxy({
      target: "http://localhost:5173",
      fetch: async (request) => {
        captured = request;
        capturedBody = await request.text();
        return new Response("upstream", { status: 201 });
      },
    });
    const response = await proxy(
      new Request("http://localhost:3000/api/items?q=1&page=2", {
        method: "POST",
        headers: { "x-keep": "yes", "content-type": "application/json" },
        body: '{"a":1}',
      })
    );
    expect(captured?.url).toBe("http://localhost:5173/api/items?q=1&page=2");
    expect(captured?.method).toBe("POST");
    expect(captured?.headers.get("x-keep")).toBe("yes");
    expect(captured?.headers.get("content-type")).toBe("application/json");
    expect(captured?.headers.get("host")).toBeNull();
    expect(capturedBody).toBe('{"a":1}');
    expect(response.status).toBe(201);
    expect(await response.text()).toBe("upstream");
  });

  test("sends GET without a body", async () => {
    let captured: Request | undefined;
    const proxy = createDevProxy({
      target: "http://127.0.0.1:8787",
      fetch: async (request) => {
        captured = request;
        return new Response("ok");
      },
    });
    await proxy(new Request("http://localhost:3000/page?x=1"));
    expect(captured?.url).toBe("http://127.0.0.1:8787/page?x=1");
    expect(captured?.method).toBe("GET");
    expect(captured?.body).toBeNull();
  });

  test("streams the upstream body and relays filtered headers", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("he"));
        controller.enqueue(encoder.encode("llo"));
        controller.close();
      },
    });
    const proxy = createDevProxy({
      target: "http://upstream.test",
      fetch: async () => {
        const headers = new Headers({
          "x-upstream": "1",
          connection: "close",
          "content-encoding": "gzip",
        });
        headers.append("set-cookie", "a=1");
        headers.append("set-cookie", "b=2");
        return new Response(stream, { status: 202, headers });
      },
    });
    const response = await proxy(new Request("http://localhost:3000/"));
    expect(response.status).toBe(202);
    expect(response.headers.get("x-upstream")).toBe("1");
    expect(response.headers.get("connection")).toBeNull();
    expect(response.headers.get("content-encoding")).toBeNull();
    expect(response.headers.getSetCookie?.() ?? []).toEqual(["a=1", "b=2"]);
    expect(response.body).toBeInstanceOf(ReadableStream);
    expect(await response.text()).toBe("hello");
  });

  test("defaults to the global fetch", async () => {
    const original = globalThis.fetch;
    let called = 0;
    globalThis.fetch = (async () => {
      called += 1;
      return new Response("stubbed");
    }) as unknown as typeof fetch;
    try {
      const proxy = createDevProxy({ target: "http://localhost:3000" });
      const response = await proxy(new Request("http://localhost:4000/x"));
      expect(await response.text()).toBe("stubbed");
      expect(called).toBe(1);
    } finally {
      globalThis.fetch = original;
    }
  });
});
