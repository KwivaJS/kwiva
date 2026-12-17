// SSE streaming — `ctx.stream` helper frames events with ids, and handlers
// returning an async iterable stream as SSE by default.

import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger } from "@kwivajs/core";

import { defineController } from "./index";
import { bootApp } from "./server/boot";
import { createServer } from "./server/server";

function testApp() {
  const logger = createLogger({ level: "error" });
  return createAppContext({} as never, {}, { started: true }, {}, {}, logger);
}

describe("server-sent events", () => {
  test("ctx.stream frames enqueued events with ids", async () => {
    const FeedController = defineController({
      prefix: "/feed",
      routes: (api) => {
        api.get("/", ({ stream }) =>
          stream((events) => {
            events.enqueue({ n: 1 });
            events.enqueue({ n: 2 });
            events.close();
          })
        );
      },
    });
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: testApp(),
      controllers: [{ name: "FeedController", controller: FeedController }],
    });

    const res = await server.handle(new Request("http://localhost/feed/"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    const text = await res.text();
    expect(text).toContain('id: 1\ndata: {"n":1}\n\n');
    expect(text).toContain('id: 2\ndata: {"n":2}\n\n');
  });

  test("async iterable handlers stream as SSE", async () => {
    const LogController = defineController({
      prefix: "/logs",
      routes: (api) => {
        api.get("/", async function* () {
          yield "a";
          yield "b";
        });
      },
    });
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: testApp(),
      controllers: [{ name: "LogController", controller: LogController }],
    });

    const res = await server.handle(new Request("http://localhost/logs/"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    const text = await res.text();
    expect(text).toContain('data: "a"');
    expect(text).toContain('data: "b"');
  });
});
