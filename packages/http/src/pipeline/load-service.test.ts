// The HTTP pipeline installs the ambient app-context scope for middleware,
// hooks, resolvers, handlers and page load() (which runs in the handler).

import { describe, expect, test } from "bun:test";

import {
  bindServiceName,
  createAppContext,
  createLogger,
  currentContext,
  defineService,
  loadService,
} from "@kwivajs/core";

import { defineController, type Middleware } from "../index";
import { bootApp } from "../server/boot";
import { createServer } from "../server/server";

const GreetService = bindServiceName(
  defineService(() => ({ greet: (name: string) => `hello ${name}` })),
  "GreetService"
);

function testApp() {
  const logger = createLogger({ level: "error" });
  return createAppContext(
    {},
    {
      GreetService: GreetService.create(
        createAppContext({}, {}, {}, {}, {}, logger)
      ),
    },
    {},
    {},
    {},
    logger
  );
}

const captureService: Middleware = {
  step: (ctx, next) => {
    ctx.store.middleware = loadService(GreetService).greet("middleware");
    ctx.store.ambient = currentContext() !== undefined;
    return next();
  },
};

const controller = defineController({
  routes: (api) => {
    api.get("/service", {
      middleware: [captureService],
      handler: (ctx) => ({
        middleware: ctx.store.middleware,
        ambientInMiddleware: ctx.store.ambient,
        handler: loadService(GreetService).greet("handler"),
        ambientInHandler: currentContext() !== undefined,
      }),
    });
  },
});

describe("ambient service access in the HTTP pipeline", () => {
  test("loadService and currentContext work in middleware and handler", async () => {
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: testApp(),
      controllers: [{ name: "ServiceController", controller }],
    });

    const res = await server.handle(new Request("http://localhost/service"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      middleware: "hello middleware",
      ambientInMiddleware: true,
      handler: "hello handler",
      ambientInHandler: true,
    });
    expect(currentContext()).toBeUndefined();
  });
});
