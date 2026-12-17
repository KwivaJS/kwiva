// The client singleton — proxy calls over the native fetch transport against
// a real server (in-process instance transport; no network).

import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger } from "@kwivajs/core";
import { bootApp, createServer, defineController } from "@kwivajs/http";

import {
  callRoute,
  client,
  initClient,
  resetClient,
  type CallOptions,
  type RouteMap,
} from "./client";
import { validateClientConfig } from "./config";
import type { ClientErrorShape } from "./config";
import { ClientRequestError } from "./route-codec";

/** Test-local typed view (codegen augmentation is covered separately). */
interface TestPosts {
  get(args: { params: { id: string } }): Promise<{ id: string }>;
  list(args: { query: { page: number } }): Promise<Array<{ page: string }>>;
  create(args: {
    body: { title: string };
  }): Promise<{ ok: boolean; echo: unknown }>;
  remove(args: {
    params: { id: string };
    body?: { reason?: string };
    query?: { reason?: string };
  }): Promise<{ deleted: string; echo?: unknown; query?: unknown }>;
}

const posts = (): TestPosts =>
  (client as unknown as { PostsController: TestPosts }).PostsController;

const ROUTES: RouteMap = {
  "PostsController.get": { method: "GET", path: "/posts/:id" },
  "PostsController.list": { method: "GET", path: "/posts" },
  "PostsController.create": { method: "POST", path: "/posts" },
  "PostsController.remove": { method: "DELETE", path: "/posts/:id" },
};

function boot(extra: Record<string, unknown> = {}) {
  const controller = defineController({
    routes: (api) => {
      api.get("/posts/:id", {
        handler: (ctx) => {
          if (ctx.params.id === "404") {
            return new Response(
              JSON.stringify({
                error: {
                  code: "NOT_FOUND",
                  message: "No such post",
                  requestId: "r1",
                },
              }),
              {
                status: 404,
                headers: { "content-type": "application/json" },
              }
            );
          }
          return {
            id: ctx.params.id,
            echo: ctx.headers["x-test"] ?? null,
          };
        },
      });
      api.get("/posts", {
        handler: (ctx) => [{ page: (ctx.query["page"] as string) ?? "1" }],
      });
      api.post("/posts", {
        handler: (ctx) => ({ ok: true, echo: ctx.body }),
      });
      api.delete("/posts/:id", {
        handler: (ctx) => ({
          deleted: ctx.params.id,
          ...(ctx.body !== undefined ? { echo: ctx.body } : {}),
          ...(ctx.query["reason"] !== undefined
            ? { query: ctx.query["reason"] }
            : {}),
        }),
      });
    },
  });
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx: createAppContext(
      { app: { name: "client-test" } } as never,
      {},
      {},
      {},
      {},
      createLogger({ level: "error" })
    ),
    controllers: [{ name: "PostsController", controller }],
  });
  initClient({
    baseUrl: "http://localhost",
    routes: ROUTES,
    instance: { handle: (request: Request) => server.handle(request) },
    ...extra,
  });
}

describe("validateClientConfig", () => {
  test("accepts a good section", () => {
    expect(() =>
      validateClientConfig({
        baseUrl: "http://localhost:3000",
        headers: { "X-Client-Version": "1.2.0" },
        credentials: "include",
        websocket: { url: "ws://localhost:3000" },
      })
    ).not.toThrow();
  });

  test("rejects malformed sections", () => {
    expect(() => validateClientConfig({})).toThrow(TypeError);
    expect(() => validateClientConfig({ baseUrl: "" })).toThrow(TypeError);
    expect(() =>
      validateClientConfig({ baseUrl: "http://x", credentials: "bogus" })
    ).toThrow(TypeError);
    expect(() =>
      validateClientConfig({ baseUrl: "http://x", websocket: { url: "" } })
    ).toThrow(TypeError);
  });
});

describe("client", () => {
  test("throws when unconfigured", () => {
    resetClient();
    expect(
      () => (client as Record<string, unknown>)["PostsController"]
    ).not.toThrow();
    // Calls (not property reads) throw.
    const call = (
      client as unknown as { PostsController: { get(): Promise<unknown> } }
    ).PostsController.get();
    return expect(call).rejects.toThrow(/not configured/);
  });

  test("GET with params", async () => {
    boot();
    try {
      const post = await posts().get({ params: { id: "7" } });
      expect(post.id).toBe("7");
    } finally {
      resetClient();
    }
  });

  test("GET with query", async () => {
    boot();
    try {
      const list = await posts().list({ query: { page: 2 } });
      expect(list).toEqual([{ page: "2" }]);
    } finally {
      resetClient();
    }
  });

  test("POST with body", async () => {
    boot();
    try {
      const created = await posts().create({ body: { title: "Hello" } });
      expect(created).toEqual({ ok: true, echo: { title: "Hello" } });
    } finally {
      resetClient();
    }
  });

  test("DELETE with params", async () => {
    boot();
    try {
      const result = await posts().remove({ params: { id: "9" } });
      expect(result).toEqual({ deleted: "9" });
    } finally {
      resetClient();
    }
  });

  test("DELETE sends the body and query", async () => {
    boot();
    try {
      const result = await posts().remove({
        params: { id: "9" },
        body: { reason: "spam" },
        query: { reason: "q" },
      });
      expect(result).toEqual({
        deleted: "9",
        echo: { reason: "spam" },
        query: "q",
      });
    } finally {
      resetClient();
    }
  });

  test("default + per-call headers merge", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/echo", {
          handler: (ctx) => ({ header: ctx.headers["x-test"] ?? null }),
        });
      },
    });
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: createAppContext(
        { app: { name: "client-test" } } as never,
        {},
        {},
        {},
        {},
        createLogger({ level: "error" })
      ),
      controllers: [{ name: "EchoController", controller }],
    });
    initClient({
      baseUrl: "http://localhost",
      headers: { "x-test": "default" },
      routes: { "EchoController.get": { method: "GET", path: "/echo" } },
      instance: { handle: (request: Request) => server.handle(request) },
    });
    try {
      const typed = client as unknown as {
        EchoController: {
          get(
            args?: Record<string, unknown>,
            opts?: CallOptions
          ): Promise<{ header: string }>;
        };
      };
      expect((await typed.EchoController.get()).header).toBe("default");
      expect(
        (await typed.EchoController.get({}, { headers: { "x-test": "over" } }))
          .header
      ).toBe("over");
    } finally {
      resetClient();
    }
  });

  test("framework errors throw normalized; onError observes", async () => {
    const seen: ClientErrorShape[] = [];
    boot({
      onError: (error: ClientErrorShape) => {
        seen.push(error);
      },
    });
    try {
      const err = (await posts()
        .get({ params: { id: "404" } })
        .catch((error: unknown) => error)) as ClientErrorShape;
      expect(err).toMatchObject({
        code: "NOT_FOUND",
        message: "No such post",
        requestId: "r1",
        status: 404,
      });
      expect(seen).toEqual([err]);
    } finally {
      resetClient();
    }
  });

  test("unknown routes and missing params throw client-side", async () => {
    boot();
    try {
      await expect(callRoute("Nope.nope", {})).rejects.toMatchObject({
        code: "NOT_FOUND",
        status: 0,
      });
      await expect(
        callRoute("PostsController.get", { params: {} })
      ).rejects.toMatchObject({ code: "VALIDATION", status: 0 });
    } finally {
      resetClient();
    }
  });

  test("route-map drift raises a clear ClientRequestError", async () => {
    boot();
    try {
      const missing = (await callRoute("PostsController.get", {
        params: {},
      }).catch((error: unknown) => error)) as ClientRequestError;
      expect(missing).toBeInstanceOf(ClientRequestError);
      expect(missing.code).toBe("VALIDATION");
      expect(missing.message).toContain('missing path param "id"');

      const extra = (await callRoute("PostsController.get", {
        params: { id: "1", slug: "x" },
      }).catch((error: unknown) => error)) as ClientRequestError;
      expect(extra).toBeInstanceOf(ClientRequestError);
      expect(extra.code).toBe("VALIDATION");
      expect(extra.message).toContain('unknown path param "slug"');
    } finally {
      resetClient();
    }
  });
});
