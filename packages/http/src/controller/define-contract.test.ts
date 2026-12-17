// defineContract — contract composition, pipeline hooks (authorize,
// prepare, transform, status), and OpenAPI passthrough.

import { describe, expect, expectTypeOf, test } from "bun:test";

import { createAppContext, createLogger } from "@kwivajs/core";
import * as v from "valibot";

import { defineContract, defineController, defineRoute } from "../index";
import type { ContractInputOf, ContractOutputOf, PathParams } from "../index";
import { splitInput } from "../pipeline/context";
import { bootApp } from "../server/boot";
import { createServer } from "../server/server";

function testApp() {
  const logger = createLogger({ level: "error" });
  return createAppContext({} as never, {}, { started: true }, {}, {}, logger);
}

function boot(name: string, controller: ReturnType<typeof defineController>) {
  const server = createServer({ port: 0 });
  bootApp(server, { appCtx: testApp(), controllers: [{ name, controller }] });
  return server;
}

const TitleBody = v.object({ title: v.pipe(v.string(), v.minLength(1)) });
const TodoView = v.object({ id: v.string(), title: v.string() });

describe("defineContract", () => {
  test("composes a sectioned input and passes the output through", () => {
    const contract = defineContract({
      request: {
        body: TitleBody,
        query: v.object({ draft: v.optional(v.string()) }),
      },
      response: { schema: TodoView, status: 201 },
    });
    const parts = splitInput(contract.input);
    expect(parts.body).toBe(TitleBody);
    expect(parts.query).toBeDefined();
    expect(parts.params).toBeUndefined();
    expect(contract.output).toBe(TodoView);
  });

  test("rejects an out-of-range response status", () => {
    expect(() =>
      defineContract({ response: { schema: TodoView, status: 99 } })
    ).toThrow(/200–599/);
  });

  test("authorize gates the handler (403 otherwise)", async () => {
    const open = defineContract({ request: { authorize: () => true } });
    const closed = defineContract({ request: { authorize: () => false } });
    const controller = defineController({
      routes: (api) => {
        api.get("/open", { contract: open, handler: () => ({ ok: true }) });
        api.get("/closed", {
          contract: closed,
          handler: () => ({ ok: true }),
        });
      },
    });
    const server = boot("GateController", controller);

    const allowed = await server.handle(new Request("http://localhost/open"));
    expect(allowed.status).toBe(200);

    const denied = await server.handle(new Request("http://localhost/closed"));
    expect(denied.status).toBe(403);
    const json = (await denied.json()) as { error: { code: string } };
    expect(json.error.code).toBe("FORBIDDEN");
  });

  test("prepare normalizes raw input before validation", async () => {
    const contract = defineContract({
      request: {
        body: TitleBody,
        prepare: () => ({
          body: { title: "untitled" },
        }),
      },
    });
    const controller = defineController({
      routes: (api) => {
        api.post("/todos", {
          contract,
          handler: (ctx) => ({ title: ctx.input.body }),
        });
      },
    });
    const server = boot("PrepController", controller);

    const res = await server.handle(
      new Request("http://localhost/todos", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ title: { title: "untitled" } });
  });

  test("response transform maps the result and status applies", async () => {
    const contract = defineContract({
      response: {
        schema: TodoView,
        status: 201,
        transform: (row) => {
          const { id, title } = row as { id: string; title: string };
          return { id, title };
        },
      },
    });
    const controller = defineController({
      routes: (api) => {
        api.post("/todos", {
          contract,
          handler: () => ({ id: "1", title: "ada", secret: "s3" }),
        });
      },
    });
    const server = boot("CreateController", controller);

    const res = await server.handle(
      new Request("http://localhost/todos", { method: "POST" })
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "1", title: "ada" });
  });

  test("contract routes document request and response schemas", async () => {
    const create = defineContract({
      request: { body: TitleBody },
      response: { schema: TodoView, status: 201 },
    });
    const controller = defineController({
      prefix: "/todos",
      routes: (api) => {
        api.post("/", {
          contract: create,
          handler: () => ({ id: "1", title: "ada" }),
        });
      },
    });
    const server = boot("TodosController", controller);

    const res = await server.handle(
      new Request("http://localhost/openapi.json")
    );
    expect(res.status).toBe(200);
    const spec = (await res.json()) as {
      paths: Record<string, Record<string, Record<string, unknown>>>;
    };
    const post = spec.paths["/todos"]?.post as unknown as {
      requestBody: { content: Record<string, { schema: unknown }> };
      responses: Record<
        string,
        { content: Record<string, { schema: unknown }> }
      >;
    };
    const bodySchema = post.requestBody.content["application/json"]?.schema as {
      properties: Record<string, unknown>;
    };
    expect(bodySchema.properties).toHaveProperty("title");
    const created = post.responses["201"]?.content["application/json"]
      ?.schema as { properties: Record<string, unknown> };
    expect(created.properties).toHaveProperty("id");
    expect(created.properties).toHaveProperty("title");
  });
});

describe("defineContract types", () => {
  test("infers body, params, and output; schema params win over the path", async () => {
    const update = defineContract({
      request: {
        params: v.object({
          id: v.pipe(
            v.string(),
            v.transform((value: string) => Number(value)),
            v.number()
          ),
        }),
        body: TitleBody,
      },
      response: { schema: TodoView },
    });
    expectTypeOf<ContractInputOf<typeof update>["body"]>().toEqualTypeOf<{
      title: string;
    }>();
    expectTypeOf<ContractInputOf<typeof update>["params"]>().toEqualTypeOf<{
      id: number;
    }>();
    expectTypeOf<ContractOutputOf<typeof update>>().toEqualTypeOf<{
      id: string;
      title: string;
    }>();
    expectTypeOf<PathParams<"/todos/:id">>().toEqualTypeOf<{ id: string }>();

    const controller = defineController({
      routes: (api) => {
        api.patch("/todos/:id", {
          contract: update,
          handler: (ctx) => {
            expectTypeOf(ctx.params.id).toEqualTypeOf<number>();
            expectTypeOf(ctx.input.body).toEqualTypeOf<{ title: string }>();
            expectTypeOf(ctx.input.params.id).toEqualTypeOf<number>();
            return { id: "1", title: ctx.input.body.title };
          },
        });
        api.get("/tenants/:tenant", {
          contract: defineContract({}),
          handler: (ctx) => {
            expectTypeOf(ctx.params.tenant).toEqualTypeOf<string>();
            return { ok: true };
          },
        });
      },
    });
    const server = boot("TypedController", controller);

    const res = await server.handle(
      new Request("http://localhost/todos/7", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "ada" }),
      })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "1", title: "ada" });
  });

  test("defineRoute mounts a contract route with schema-typed params", async () => {
    const show = defineRoute({
      contract: defineContract({
        request: { params: v.object({ id: v.string() }) },
        response: { schema: TodoView },
      }),
      handler: (ctx) => {
        expectTypeOf(ctx.input.params.id).toEqualTypeOf<string>();
        return { id: ctx.input.params.id, title: "ada" };
      },
    });
    const controller = defineController({
      routes: (api) => {
        api.get("/todos/:id", show);
      },
    });
    const server = boot("ShowController", controller);

    const res = await server.handle(new Request("http://localhost/todos/42"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "42", title: "ada" });
  });
});
