// OpenAPI — Scalar docs from the manifest: valibot contracts surface as
// request/response schemas, route metadata as operations, models as
// components, WS routes stay hidden, and Kwiva validation stays authoritative.

import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger } from "@kwivajs/core";
import { defineModel, resetRegistry } from "@kwivajs/data";
import * as v from "valibot";

import { defineController, v as schema } from "./index";
import type { OpenAPIOptions } from "./server/openapi";
import { bootApp } from "./server/boot";
import { createServer } from "./server/server";

function testApp() {
  const logger = createLogger({ level: "error" });
  return createAppContext({} as never, {}, { started: true }, {}, {}, logger);
}

const TodoInput = v.object({
  body: v.object({ title: v.pipe(v.string(), v.minLength(1)) }),
  query: v.object({ draft: v.optional(v.string()) }),
});
const TodoView = v.object({ id: v.string(), title: v.string() });

const TodosController = defineController({
  prefix: "/todos",
  routes: (api) => {
    api.post("/", {
      input: TodoInput,
      output: TodoView,
      summary: "Create a todo",
      description: "Creates a todo with the given title.",
      tags: ["todos"],
      handler: (ctx) => ({
        id: "1",
        title: (ctx.input.body as { title: string }).title,
      }),
    });
    api.get("/:id", (ctx) => ({ id: ctx.params.id }));
    api.ws("/feed", {
      handler: async function* () {
        yield 1;
      },
    });
  },
});

function bootTodos(openAPI?: OpenAPIOptions) {
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx: testApp(),
    controllers: [{ name: "TodosController", controller: TodosController }],
    openAPI,
  });
  return server;
}

describe("openapi", () => {
  test("documents valibot contracts with operation metadata", async () => {
    const server = bootTodos();
    const res = await server.handle(
      new Request("http://localhost/openapi.json")
    );
    expect(res.status).toBe(200);
    const spec = (await res.json()) as {
      openapi: string;
      paths: Record<string, Record<string, Record<string, unknown>>>;
      "x-kwiva-websockets": Array<{ routeId: string; path: string }>;
    };
    expect(spec.openapi.startsWith("3.1.")).toBe(true);
    const post = spec.paths["/todos"]?.post as unknown as {
      operationId: string;
      summary: string;
      description: string;
      tags: string[];
      parameters: Array<{ name: string; in: string; required: boolean }>;
      requestBody: {
        content: Record<string, { schema: Record<string, unknown> }>;
      };
      responses: Record<string, { content: Record<string, unknown> }>;
    };
    expect(post.operationId).toBe("TodosController.create");
    expect(post.summary).toBe("Create a todo");
    expect(post.description).toBe("Creates a todo with the given title.");
    expect(post.tags).toEqual(["todos"]);
    const bodySchema = post.requestBody.content["application/json"]?.schema as {
      properties: Record<string, { type: string; minLength: number }>;
      required: string[];
    };
    expect(bodySchema.properties.title?.type).toBe("string");
    expect(bodySchema.properties.title?.minLength).toBe(1);
    expect(bodySchema.required).toContain("title");
    const draft = post.parameters.find((p) => p.name === "draft");
    expect(draft?.in).toBe("query");
    expect(draft?.required).toBe(false);
    const view = (
      post.responses["200"] as unknown as {
        content: Record<string, { schema: Record<string, unknown> }>;
      }
    ).content["application/json"]?.schema as {
      properties: Record<string, unknown>;
    };
    expect(view.properties).toHaveProperty("id");
    expect(view.properties).toHaveProperty("title");
    // WS routes have no HTTP operation but stay discoverable.
    expect(spec.paths).not.toHaveProperty("/todos/feed");
    expect(spec["x-kwiva-websockets"]).toHaveLength(1);
  });

  test("/docs serves the Scalar UI", async () => {
    const server = bootTodos({ scalar: { withDefaultFonts: false } });
    const docs = await server.handle(new Request("http://localhost/docs"));
    expect(docs.status).toBe(200);
    expect(docs.headers.get("content-type")).toContain("text/html");
    const html = await docs.text();
    expect(html.includes("scalar") || html.includes("api-reference")).toBe(
      true
    );
    // The npm package is a devDependency here, so the UI is self-hosted.
    expect(html).toContain('src="/docs/assets/scalar.js"');
    const asset = await server.handle(
      new Request("http://localhost/docs/assets/scalar.js")
    );
    expect(asset.status).toBe(200);
    expect(asset.headers.get("content-type")).toContain("text/javascript");
    expect(asset.headers.get("cache-control")).toContain("immutable");
    expect((await asset.text()).length).toBeGreaterThan(1000);
  });

  test("/docs uses a self-hosted UI bundle when configured", async () => {
    const server = bootTodos({ docsScriptUrl: "/assets/scalar.js" });
    const docs = await server.handle(new Request("http://localhost/docs"));
    const html = await docs.text();
    expect(html).toContain('src="/assets/scalar.js"');
    expect(html).not.toContain("cdn.jsdelivr.net");
  });

  test("Kwiva validation stays authoritative (422, not an engine error)", async () => {
    const server = bootTodos();
    const res = await server.handle(
      new Request("http://localhost/todos", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(res.status).toBe(422);
    const json = (await res.json()) as {
      error: { code: string; fields?: Record<string, unknown> };
    };
    expect(json.error.code).toBe("VALIDATION");
    expect(json.error.fields).toHaveProperty("title");
  });

  test("emits model component schemas", async () => {
    resetRegistry();
    try {
      const Todo = defineModel(
        (f) => ({
          id: f.id(),
          title: f.string(),
          done: f.boolean().default(false),
        }),
        { name: "Todo" }
      );
      const server = createServer({ port: 0 });
      bootApp(server, {
        appCtx: testApp(),
        controllers: [{ name: "TodosController", controller: TodosController }],
        models: [Todo as unknown as object],
      });
      const res = await server.handle(
        new Request("http://localhost/openapi.json")
      );
      const spec = (await res.json()) as {
        components: {
          schemas: Record<
            string,
            {
              type: string;
              properties: Record<string, unknown>;
              required?: string[];
            }
          >;
        };
      };
      const todo = spec.components.schemas.Todo;
      expect(todo).toMatchObject({
        type: "object",
        properties: {
          title: { type: "string" },
          done: { type: "boolean" },
        },
      });
      expect(todo?.required).toContain("title");
    } finally {
      resetRegistry();
    }
  });

  test("schema builders re-export via @kwivajs/http (v)", () => {
    expect(typeof schema.object).toBe("function");
    expect(typeof schema.string).toBe("function");
  });
});

describe("openapi disabled", () => {
  function bootRaw(openAPI: boolean | OpenAPIOptions) {
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: testApp(),
      controllers: [{ name: "TodosController", controller: TodosController }],
      openAPI,
    });
    return server;
  }

  test("{ enabled: false } does not mount /docs or /openapi.json", async () => {
    const server = bootRaw({ enabled: false });
    expect(
      (await server.handle(new Request("http://localhost/openapi.json"))).status
    ).toBe(404);
    expect(
      (await server.handle(new Request("http://localhost/docs"))).status
    ).toBe(404);
    expect(
      (await server.handle(new Request("http://localhost/todos/1"))).status
    ).toBe(200);
  });

  test("openAPI:false disables mounting", async () => {
    const server = bootRaw(false);
    expect(
      (await server.handle(new Request("http://localhost/openapi.json"))).status
    ).toBe(404);
    expect(
      (await server.handle(new Request("http://localhost/docs"))).status
    ).toBe(404);
  });

  test("openAPI:true keeps mounting", async () => {
    const server = bootRaw(true);
    expect(
      (await server.handle(new Request("http://localhost/openapi.json"))).status
    ).toBe(200);
  });
});
