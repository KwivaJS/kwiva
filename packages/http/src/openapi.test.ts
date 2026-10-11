// OpenAPI — spec rendering from the manifest plus the served endpoints.

import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger } from "@kwiva/core";

import { defineController } from "./index";
import { bootApp } from "./server/boot";
import { createServer } from "./server/server";
import { renderOpenAPI } from "./openapi";

function testApp() {
  const logger = createLogger({ level: "error" });
  return createAppContext({} as never, {}, { started: true }, {}, {}, logger);
}

describe("openapi", () => {
  test("renders paths with operation ids; WS routes listed separately", () => {
    const PostsController = defineController({
      prefix: "/posts",
      routes: (api) => {
        api.get("/", () => ({ ok: true }));
        api.get("/:id", () => ({ ok: true }));
        api.ws("/feed", {
          handler: async function* () {
            yield 1;
          },
        });
      },
    });
    const server = createServer({ port: 0 });
    const manifest = bootApp(server, {
      appCtx: testApp(),
      controllers: [{ name: "PostsController", controller: PostsController }],
    });
    const spec = renderOpenAPI(manifest) as {
      paths: Record<string, Record<string, { operationId: string }>>;
      "x-kwiva-websockets": Array<{ routeId: string; path: string }>;
    };
    expect(spec.paths["/posts"]?.get?.operationId).toBe("PostsController.list");
    expect(spec.paths["/posts/{id}"]?.get?.operationId).toBe(
      "PostsController.get"
    );
    expect(spec["x-kwiva-websockets"]).toHaveLength(1);
  });

  test("/openapi.json and /docs are served", async () => {
    const PostsController = defineController({
      prefix: "/posts",
      routes: (api) => {
        api.get("/", () => ({ ok: true }));
      },
    });
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: testApp(),
      controllers: [{ name: "PostsController", controller: PostsController }],
    });

    const res = await server.handle(
      new Request("http://localhost/openapi.json")
    );
    expect(res.status).toBe(200);
    const spec = (await res.json()) as { openapi: string; paths: unknown };
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.paths).toHaveProperty("/posts");

    const docs = await server.handle(new Request("http://localhost/docs"));
    expect(docs.status).toBe(200);
    expect(docs.headers.get("content-type")).toContain("text/html");
  });
});
