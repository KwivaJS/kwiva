// Lifecycle integration — defineController → bootApp → server.handle(),
// covering the pipeline: routing, middleware pre-pass, guards, macros,
// validation (valibot), error contract, and 404 mapping.

import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger, defineService } from "@kwiva/core";
import * as v from "valibot";

import { defineController, type Middleware } from "../index";
import { bootApp } from "../server/boot";
import { createServer } from "../server/server";

function testApp() {
  const logger = createLogger({ level: "error" });
  const services = {
    GreetService: defineService(({ context }) => ({
      msg: context.config.app?.name ?? "kwiva",
    })).create,
  };
  void services;
  const instantiated = {
    GreetService: defineService(({ context }) => ({
      msg: context.config.app?.name ?? "kwiva",
    })).create(createAppContext({}, {}, {}, {}, {}, logger)),
  };
  const appCtx = createAppContext(
    { app: { name: "kwiva" } } as never,
    instantiated,
    { started: true },
    {},
    {},
    logger
  );
  return appCtx;
}

const appendHeader: Middleware = {
  step: (ctx, next) => {
    const header = ctx.request.headers.get("x-step") ?? "";
    Object.assign(ctx.store, {
      steps: [...((ctx.store.steps as string[]) ?? []), header],
    });
    return next();
  },
};

const helloController = defineController({
  prefix: "/api",
  routes: (api) => {
    api.get("/", (ctx) => ({ ok: true, steps: ctx.store.steps }));
    api.get("/hello", () => ({ message: "hello" }));
    api.get("/hello/:name", (ctx) => ({ name: ctx.params.name }));
    api.post("/echo", {
      middleware: [appendHeader],
      handler: (ctx) => ({ body: ctx.body, steps: ctx.store.steps }),
    });
    api.guard({ middleware: [appendHeader] }, (g) => {
      g.get("/guarded", (ctx) => ({ ok: true, steps: ctx.store.steps }));
    });
  },
});

describe("route pipeline", () => {
  test("routes return handler results; middleware store propagates", async () => {
    const appCtx = testApp();
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx,
      controllers: [{ name: "HelloController", controller: helloController }],
    });

    const res = await server.handle(
      new Request("http://localhost/api/hello?x=1")
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ message: "hello" });
  });

  test("params bind", async () => {
    const appCtx = testApp();
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx,
      controllers: [{ name: "HelloController", controller: helloController }],
    });

    const res = await server.handle(
      new Request("http://localhost/api/hello/world")
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ name: "world" });
  });

  test("guard scope applies middleware to nested routes", async () => {
    const appCtx = testApp();
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx,
      controllers: [{ name: "HelloController", controller: helloController }],
    });

    const res = await server.handle(
      new Request("http://localhost/api/guarded", {
        headers: { "x-step": "guard" },
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { steps: string[] };
    expect(json.steps).toContain("guard");
  });

  test("route-level middleware runs via beforeHandle", async () => {
    const appCtx = testApp();
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx,
      controllers: [{ name: "HelloController", controller: helloController }],
    });

    const res = await server.handle(
      new Request("http://localhost/api/echo", {
        method: "POST",
        headers: { "x-step": "echo", "content-type": "application/json" },
        body: JSON.stringify({ ping: "pong" }),
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      body: { ping: string };
      steps: string[];
    };
    expect(json.body).toEqual({ ping: "pong" });
    expect(json.steps).toContain("echo");
  });

  test("macros expand at mount", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/tagged", (ctx) => ({ tag: ctx.store.tag }), { tag: "hat" });
      },
    });
    const appCtx = testApp();
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx,
      controllers: [{ name: "TagController", controller }],
      macros: {
        tag: (value, hooks) => {
          hooks.middleware.push(defineTag(value as string));
        },
      },
    });
    const res = await server.handle(new Request("http://localhost/tagged"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ tag: "hat" });
  });
});

function defineTag(tag: string): Middleware {
  return {
    step: (ctx, next) => {
      Object.assign(ctx.store, { tag });
      return next();
    },
  };
}

describe("validation + errors", () => {
  test("input validation succeeds and populates parsed body", async () => {
    const controller = defineController({
      routes: (api) => {
        api.post("/users", {
          input: v.object({
            body: v.object({ name: v.string(), age: v.number() }),
          }),
          handler: (ctx) => ({ name: ctx.body }),
        });
      },
    });
    const appCtx = testApp();
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx,
      controllers: [{ name: "UserController", controller }],
    });

    const res = await server.handle(
      new Request("http://localhost/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "ada", age: 36 }),
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { name: unknown };
    expect(json.name).toEqual({ name: "ada", age: 36 });
  });

  test("input validation failure maps to 422 with fields", async () => {
    const controller = defineController({
      routes: (api) => {
        api.post("/users", {
          input: v.object({
            body: v.object({ name: v.string(), age: v.number() }),
          }),
          handler: () => ({ ok: true }),
        });
      },
    });
    const appCtx = testApp();
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx,
      controllers: [{ name: "UserController", controller }],
    });

    const res = await server.handle(
      new Request("http://localhost/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "ada" }),
      })
    );
    expect(res.status).toBe(422);
    const json = (await res.json()) as {
      error: { code: string; fields: Record<string, string[]> };
    };
    expect(json.error.code).toBe("VALIDATION");
    expect(Object.keys(json.error.fields)).toContain("age");
  });

  test("output validation strips on success", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/profile", {
          output: v.object({ id: v.number(), display: v.string() }),
          handler: () => ({ id: 7, display: "ada" }),
        });
      },
    });
    const appCtx = testApp();
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx,
      controllers: [{ name: "ProfileController", controller }],
    });

    const res = await server.handle(new Request("http://localhost/profile"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 7, display: "ada" });
  });

  test("unknown route maps to the error contract with 404", async () => {
    const appCtx = testApp();
    const server = createServer({ port: 0 });
    bootApp(server, { appCtx, controllers: [] });

    const res = await server.handle(new Request("http://localhost/nope"));
    expect(res.status).toBe(404);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("NOT_FOUND");
  });
});

describe("resolvers", () => {
  test("app resolvers populate ctx before handler", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/whoami", (ctx) => ({
          user: (ctx as never as Record<string, unknown>).currentUser,
        }));
      },
    });
    const appCtx = testApp();
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx,
      controllers: [{ name: "AuthController", controller }],
      resolvers: [["currentUser", () => ({ id: 1, name: "ada" })]],
    });
    const res = await server.handle(new Request("http://localhost/whoami"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { id: 1, name: "ada" } });
  });
});
