// WebSocket integration — defineController → bootApp → real socket:
// generator bridging both directions, upgrade-time middleware rejection,
// channel relay, and presence join/leave with disconnect cleanup.

import { beforeEach, describe, expect, test } from "bun:test";

import {
  bindServiceName,
  config,
  createAppContext,
  createLogger,
  defineService,
  loadService,
  request as ambientRequest,
} from "@kwiva/core";
import * as v from "valibot";

import { defineController, error, type Middleware } from "../index";
import { bootApp } from "../server/boot";
import { createServer, type AppServer } from "../server/server";
import { broadcast, channel, resetChannels } from "./channel";
import { openConnection } from "./connection";
import { presence, resetPresence } from "./presence";
import { resetHub } from "./hub";
import type { WsContext } from "./websocket";

const GreetService = bindServiceName(
  defineService(() => ({ greet: (name: string) => `hello ${name}` })),
  "GreetService"
);

function testApp() {
  const logger = createLogger({ level: "error" });
  return createAppContext({} as never, {}, { started: true }, {}, {}, logger);
}

/** App ctx with config + a service, for ambient-scope assertions. */
function scopedApp() {
  const logger = createLogger({ level: "error" });
  const base = createAppContext(
    { app: { name: "ws-scope" } } as never,
    {},
    {},
    {},
    {},
    logger
  );
  return createAppContext(
    { app: { name: "ws-scope" } } as never,
    { GreetService: GreetService.create(base) },
    {},
    {},
    {},
    logger
  );
}

interface Client {
  ws: WebSocket;
  opened(): Promise<void>;
  send(value: unknown): void;
  next(): Promise<unknown>;
}

/** Attach handlers at creation so no message is lost to a race. */
function connect(port: number, path: string): Client {
  const ws = new WebSocket(`ws://localhost:${port}${path}`);
  const box: unknown[] = [];
  const waiters: Array<() => void> = [];
  let failed: unknown = null;
  const wake = (): void => {
    for (const w of waiters.splice(0)) w();
  };
  ws.onmessage = (event) => {
    box.push(JSON.parse(event.data as string) as unknown);
    wake();
  };
  ws.onerror = () => {
    failed = new Error("ws error");
    wake();
  };
  return {
    ws,
    opened: () =>
      new Promise<void>((resolve, reject) => {
        ws.onopen = () => resolve();
        ws.onerror = () => reject(new Error("ws open failed"));
      }),
    send: (value: unknown) => {
      ws.send(JSON.stringify(value));
    },
    next: async () => {
      const start = Date.now();
      while (box.length === 0) {
        if (failed !== null) throw failed;
        if (Date.now() - start > 5000) throw new Error("ws timeout");
        await new Promise<void>((r) => {
          waiters.push(r);
        });
      }
      return box.shift();
    },
  };
}

async function waitFor(cond: () => boolean): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 5000) throw new Error("waitFor timeout");
    await new Promise((r) => setTimeout(r, 20));
  }
}

beforeEach(() => {
  resetHub();
  resetPresence();
  resetChannels();
});

describe("websocket routes", () => {
  test("generator yields reach the client; client messages arrive via yield", async () => {
    const ChatController = defineController({
      prefix: "/chat",
      routes: (api) => {
        api.ws("/echo", {
          input: v.object({ query: v.object({}) }),
          handler: async function* () {
            yield { type: "welcome" };
            const msg = (yield { type: "ready" }) as unknown;
            yield { type: "echo", msg };
          },
        });
      },
    });
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: testApp(),
      controllers: [{ name: "ChatController", controller: ChatController }],
    });
    await server.start(0);

    const client = connect(server.port, "/chat/echo");
    await client.opened();
    client.send({ hello: "first" });
    expect(await client.next()).toEqual({ type: "welcome" });
    client.send({ hello: "second" });
    expect(await client.next()).toEqual({ type: "ready" });
    expect(await client.next()).toEqual({
      type: "echo",
      msg: { hello: "second" },
    });
    client.ws.close();
    await server.stop();
  });

  test("upgrade middleware rejection returns the error contract", async () => {
    const deny: Middleware = {
      step: () => error("UNAUTHORIZED", "no session"),
    };
    const ChatController = defineController({
      prefix: "/chat",
      routes: (api) => {
        api.ws("/secret", {
          middleware: [deny],
          handler: async function* () {
            yield { type: "unreachable" };
          },
        });
      },
    });
    const server: AppServer = createServer({ port: 0 });
    bootApp(server, {
      appCtx: testApp(),
      controllers: [{ name: "ChatController", controller: ChatController }],
    });
    await server.start(0);

    const res = await fetch(`http://localhost:${server.port}/chat/secret`, {
      headers: { upgrade: "websocket", connection: "upgrade" },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: expect.objectContaining({ code: "UNAUTHORIZED" }),
    });
    await server.stop();
  });

  test("upgrade input validation rejects bad query with 422", async () => {
    const ChatController = defineController({
      prefix: "/chat",
      routes: (api) => {
        api.ws("/feed", {
          input: v.object({ query: v.object({ token: v.string() }) }),
          handler: async function* () {
            yield { type: "unreachable" };
          },
        });
      },
    });
    const server: AppServer = createServer({ port: 0 });
    bootApp(server, {
      appCtx: testApp(),
      controllers: [{ name: "ChatController", controller: ChatController }],
    });
    await server.start(0);

    const res = await fetch(`http://localhost:${server.port}/chat/feed`, {
      headers: { upgrade: "websocket", connection: "upgrade" },
    });
    expect(res.status).toBe(422);
    await server.stop();
  });

  test("channel subscribe relays server-side broadcasts", async () => {
    channel("posts");
    const ChatController = defineController({
      prefix: "/chat",
      routes: (api) => {
        api.ws("/feed", {
          handler: async function* (ctx) {
            yield* (ctx as WsContext).channel.subscribe("posts");
          },
        });
      },
    });
    const server: AppServer = createServer({ port: 0 });
    bootApp(server, {
      appCtx: testApp(),
      controllers: [{ name: "ChatController", controller: ChatController }],
    });
    await server.start(0);

    const client = connect(server.port, "/chat/feed");
    await client.opened();
    await new Promise((r) => setTimeout(r, 100));
    broadcast("posts", { type: "created", id: 1 });
    expect(await client.next()).toEqual({ type: "created", id: 1 });
    client.ws.close();
    await server.stop();
  });

  test("presence tracks joins; disconnect runs cleanup", async () => {
    const joined: unknown[] = [];
    const left: unknown[] = [];
    presence("chat:{roomId}")
      .onJoin((evt) => {
        joined.push(evt);
      })
      .onLeave((evt) => {
        left.push(evt);
      });
    const ChatController = defineController({
      prefix: "/chat",
      routes: (api) => {
        api.ws("/:room", {
          handler: async function* (ctx) {
            const wsCtx = ctx as WsContext;
            wsCtx.presence.join("chat:lobby", { id: "u1" });
            yield {
              type: "members",
              members: wsCtx.presence.members("chat:lobby"),
            };
            return () => {
              wsCtx.presence.leave("chat:lobby", "u1");
            };
          },
        });
      },
    });
    const server: AppServer = createServer({ port: 0 });
    bootApp(server, {
      appCtx: testApp(),
      controllers: [{ name: "ChatController", controller: ChatController }],
    });
    await server.start(0);

    const client = connect(server.port, "/chat/lobby");
    expect(await client.next()).toEqual({
      type: "members",
      members: [{ id: "u1" }],
    });
    expect(joined).toHaveLength(1);
    client.ws.close();
    await waitFor(() => left.length === 1);
    await server.stop();
  });

  test("upgrade and handler run in the HTTP pipeline scopes", async () => {
    const scopeMiddleware: Middleware = {
      step: (ctx, next) => {
        ctx.store.middleware = loadService(GreetService).greet("middleware");
        ctx.store.configSeen = config("app.name");
        ctx.store.requestSeen = ambientRequest() !== undefined;
        return next();
      },
    };
    const ChatController = defineController({
      prefix: "/chat",
      routes: (api) => {
        api.guard(
          {
            beforeHandle: (ctx) => {
              ctx.store.hook = loadService(GreetService).greet("hook");
            },
          },
          (g) => {
            g.ws("/scoped", {
              middleware: [scopeMiddleware],
              handler: async function* (ctx) {
                yield {
                  middleware: ctx.store.middleware,
                  hook: ctx.store.hook,
                  handler: loadService(GreetService).greet("handler"),
                  config: config("app.name"),
                  configInMiddleware: ctx.store.configSeen,
                  requestInMiddleware: ctx.store.requestSeen,
                  requestInHandler: ambientRequest() !== undefined,
                };
              },
            });
          }
        );
      },
    });
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: scopedApp(),
      controllers: [{ name: "ChatController", controller: ChatController }],
    });
    await server.start(0);

    const client = connect(server.port, "/chat/scoped");
    await client.opened();
    expect(await client.next()).toEqual({
      middleware: "hello middleware",
      hook: "hello hook",
      handler: "hello handler",
      config: "ws-scope",
      configInMiddleware: "ws-scope",
      requestInMiddleware: true,
      requestInHandler: true,
    });
    client.ws.close();
    await server.stop();
  });

  test("open refuses a connection with no validated upgrade ctx", () => {
    let closed: number | undefined;
    let ran = false;
    const route = defineController({
      routes: (api) => {
        api.ws("/refuse", {
          handler: async function* () {
            ran = true;
            yield { type: "unreachable" };
          },
        });
      },
    }).routes[0]!;
    const ws = {
      data: { elysia: { request: new Request("http://localhost/refuse") } },
      close: (code?: number) => {
        closed = code;
      },
      send: () => undefined,
    };
    openConnection(ws, testApp(), route);
    expect(closed).toBe(1008);
    expect(ran).toBe(false);
  });
});
