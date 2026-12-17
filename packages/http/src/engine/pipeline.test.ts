// Pipeline phases: parse → validate → middleware → authorize → handler →
// shape → after, with one error boundary.

import { describe, expect, test } from "bun:test";

import {
  createAppContext,
  createLogger,
  KwivaError,
  type AppContext,
} from "@kwivajs/core";
import * as v from "valibot";

import { defineContract } from "../controller/define-contract";
import {
  defineController,
  type RouteDefinition,
} from "../controller/define-controller";
import { defineMiddleware } from "../middleware/define-middleware";
import { compileRoute, dispatch } from "./pipeline";

const app = createAppContext(
  {} as never,
  {},
  {},
  {},
  {},
  createLogger({ level: "error" })
);

type Api = Parameters<Parameters<typeof defineController>[0]["routes"]>[0];

function collect(setup: (api: Api) => void): RouteDefinition[] {
  return defineController({ routes: setup }).routes;
}

function routeOf(setup: (api: Api) => void): RouteDefinition {
  return collect(setup)[0] as RouteDefinition;
}

async function run(
  route: RouteDefinition,
  request: Request,
  params: Record<string, string> = {},
  appCtx: AppContext = app,
  resolvers?: Array<[string, unknown]>
): Promise<Response> {
  const compiled = compileRoute(route, appCtx, resolvers);
  const search = new URL(request.url).search;
  const response = await dispatch(compiled, request, params, search);
  if (response === undefined) throw new Error("expected a response");
  return response;
}

const get = (path = "/x"): Request => new Request(`http://localhost${path}`);

describe("handler results", () => {
  test("objects become JSON", async () => {
    const res = await run(
      routeOf((api) => api.get("/x", () => ({ a: 1 }))),
      get()
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ a: 1 });
  });

  test("strings stay plain text without a content type", async () => {
    const res = await run(
      routeOf((api) => api.get("/x", () => "hello")),
      get()
    );
    expect(res.headers.get("content-type")).toBeNull();
    expect(await res.text()).toBe("hello");
  });

  test("undefined and null become an empty 200", async () => {
    for (const value of [undefined, null]) {
      const res = await run(
        routeOf((api) => api.get("/x", () => value)),
        get()
      );
      expect(res.status).toBe(200);
      expect(await res.text()).toBe("");
    }
  });

  test("numbers and booleans stringify", async () => {
    expect(
      await (
        await run(
          routeOf((api) => api.get("/x", () => 42)),
          get()
        )
      ).text()
    ).toBe("42");
    expect(
      await (
        await run(
          routeOf((api) => api.get("/x", () => true)),
          get()
        )
      ).text()
    ).toBe("true");
  });

  test("async iterables stream as SSE", async () => {
    const res = await run(
      routeOf((api) =>
        api.get("/x", async function* () {
          yield "a";
          yield "b";
        })
      ),
      get()
    );
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    const text = await res.text();
    expect(text).toContain('data: "a"');
    expect(text).toContain('data: "b"');
  });
});

describe("input validation", () => {
  test("declared sections validate and reach ctx.input", async () => {
    const route = routeOf((api) =>
      api.post("/users/:id", {
        input: v.object({
          body: v.object({ name: v.string() }),
          params: v.object({ id: v.string() }),
          query: v.object({ page: v.pipe(v.string(), v.transform(Number)) }),
        }),
        handler: (ctx) => ({
          body: ctx.input.body,
          params: ctx.input.params,
          query: ctx.input.query,
          raw: ctx.query,
        }),
      })
    );
    const res = await run(
      route,
      new Request("http://localhost/users/7?page=2", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "ada" }),
      }),
      { id: "7" }
    );
    expect(await res.json()).toEqual({
      body: { name: "ada" },
      params: { id: "7" },
      query: { page: 2 },
      raw: { page: "2" },
    });
  });

  test("the first failure is a 422 with dotted fields", async () => {
    const route = routeOf((api) =>
      api.post("/users", {
        input: v.object({ body: v.object({ name: v.string() }) }),
        handler: () => ({ ok: true }),
      })
    );
    const res = await run(
      route,
      new Request("http://localhost/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      })
    );
    expect(res.status).toBe(422);
    const json = (await res.json()) as {
      error: { code: string; fields: Record<string, string[]> };
    };
    expect(json.error.code).toBe("VALIDATION");
    expect(Object.keys(json.error.fields)).toContain("name");
  });

  test("prepare overrides the raw input before validation", async () => {
    const contract = defineContract({
      request: {
        body: v.object({ name: v.string() }),
        prepare: (raw) => ({ body: { name: String(raw.query["name"]) } }),
      },
    });
    const route = routeOf((api) =>
      api.post("/x", { contract, handler: (ctx) => ctx.input.body })
    );
    const res = await run(
      route,
      new Request("http://localhost/x?name=prepared", { method: "POST" })
    );
    expect(await res.json()).toEqual({ name: "prepared" });
  });
});

describe("middleware, authorization and hooks", () => {
  test("middleware runs before the handler and can extend the context", async () => {
    const route = routeOf((api) =>
      api.get("/x", {
        middleware: [
          defineMiddleware((_ctx, next) =>
            next({ user: { id: "u1" } } as never)
          ),
        ],
        handler: (ctx) => ({ user: ctx.user }),
      })
    );
    expect(await (await run(route, get())).json()).toEqual({
      user: { id: "u1" },
    });
  });

  test("next({ ...ctx, user }) keeps the context working", async () => {
    const route = routeOf((api) =>
      api.get("/x", {
        middleware: [
          defineMiddleware((ctx, next) =>
            next({ ...ctx, user: { id: "u2" } } as never)
          ),
        ],
        handler: (ctx) => {
          ctx.header("x-after", "1");
          return { user: ctx.user };
        },
      })
    );
    const res = await run(route, get());
    expect(res.headers.get("x-after")).toBe("1");
    expect(await res.json()).toEqual({ user: { id: "u2" } });
  });

  test("a middleware Response short-circuits with staged headers", async () => {
    let reached = false;
    const route = routeOf((api) =>
      api.get("/x", {
        middleware: [
          defineMiddleware((ctx) => {
            ctx.header("x-stop", "yes");
            return new Response("stop", { status: 401 });
          }),
        ],
        handler: () => {
          reached = true;
          return "unreachable";
        },
      })
    );
    const res = await run(route, get());
    expect(res.status).toBe(401);
    expect(res.headers.get("x-stop")).toBe("yes");
    expect(reached).toBe(false);
  });

  test("contract authorize refuses with 403", async () => {
    const contract = defineContract({ request: { authorize: () => false } });
    const route = routeOf((api) =>
      api.get("/x", { contract, handler: () => "unreachable" })
    );
    expect((await run(route, get())).status).toBe(403);
  });

  test("permission checks read the checker at request time", async () => {
    const mutable: AppContext = createAppContext(
      {} as never,
      {},
      {},
      {},
      {},
      createLogger({ level: "error" })
    );
    const route = routeOf((api) =>
      api.get("/x", { permission: "posts.read", handler: () => "ok" })
    );
    // No checker installed: allowed (legacy behavior).
    expect((await run(route, get(), {}, mutable)).status).toBe(200);
    mutable.permissions = { can: () => false };
    expect((await run(route, get(), {}, mutable)).status).toBe(403);
  });

  test("beforeHandle hooks short-circuit; afterHandle hooks observe", async () => {
    const seen: number[] = [];
    const route = routeOf((api) =>
      api.guard(
        {
          beforeHandle: () => new Response("hook", { status: 418 }),
          afterHandle: (ctx) => {
            seen.push(ctx.response.status);
          },
        },
        (g) => {
          g.get("/x", () => "unreachable");
        }
      )
    );
    const res = await run(route, get());
    expect(res.status).toBe(418);
    // A short-circuit from a hook is final: after hooks do not run.
    expect(seen).toEqual([]);
  });

  test("after hooks run with the shaped response", async () => {
    const seen: number[] = [];
    const route = routeOf((api) =>
      api.guard(
        {
          afterHandle: (ctx) => {
            seen.push(ctx.response.status);
          },
        },
        (g) => {
          g.get("/x", () => ({ ok: true }));
        }
      )
    );
    await run(route, get());
    expect(seen).toEqual([200]);
  });

  test("resolvers populate the context before the handler", async () => {
    const route = routeOf((api) =>
      api.get(
        "/x",
        (ctx) => (ctx as unknown as { currentUser: unknown }).currentUser
      )
    );
    const res = await run(route, get(), {}, app, [
      ["currentUser", () => ({ id: 1 })],
    ]);
    expect(await res.json()).toEqual({ id: 1 });
  });
});

describe("fast path selection", () => {
  const plainOf = (
    route: RouteDefinition,
    resolvers?: Array<[string, unknown]>
  ): boolean => compileRoute(route, app, resolvers).plain;

  test("a bare route is plain; an empty resolver list is not a phase", () => {
    const bare = routeOf((api) => api.get("/x", () => "ok"));
    expect(plainOf(bare)).toBe(true);
    expect(plainOf(bare, [])).toBe(true);
    expect(plainOf(bare, [["currentUser", () => null]])).toBe(false);
  });

  test("middleware, validation, contracts, hooks, bindings and permissions opt out", () => {
    const middleware = defineMiddleware((_ctx, next) => next());
    expect(
      plainOf(
        routeOf((api) =>
          api.get("/x", { middleware: [middleware], handler: () => "ok" })
        )
      )
    ).toBe(false);
    expect(
      plainOf(
        routeOf((api) =>
          api.get("/x", {
            input: v.object({ query: v.object({ a: v.string() }) }),
            handler: () => "ok",
          })
        )
      )
    ).toBe(false);
    expect(
      plainOf(
        routeOf((api) =>
          api.get("/x", {
            contract: defineContract({ request: { authorize: () => true } }),
            handler: () => "ok",
          })
        )
      )
    ).toBe(false);
    expect(
      plainOf(
        routeOf((api) =>
          api.get("/x", {
            contract: defineContract({ response: { status: 201 } }),
            handler: () => "ok",
          })
        )
      )
    ).toBe(false);
    expect(
      plainOf(
        routeOf((api) =>
          api.guard({ beforeHandle: () => undefined }, (g) =>
            g.get("/x", () => "ok")
          )
        )
      )
    ).toBe(false);
    expect(
      plainOf(
        routeOf((api) =>
          api.get("/x", {
            bind: { x: { find: async () => null } },
            handler: () => "ok",
          })
        )
      )
    ).toBe(false);
    expect(
      plainOf(
        routeOf((api) =>
          api.get("/x", { permission: "x.read", handler: () => "ok" })
        )
      )
    ).toBe(false);
  });

  test("a plain route still exposes params, query, body, input and helpers", async () => {
    const route = routeOf((api) =>
      api.post("/users/:id", (ctx) => ({
        params: ctx.params,
        query: ctx.query,
        body: ctx.body,
        input: ctx.input,
        contentType: ctx.text("ok").headers.get("content-type"),
      }))
    );
    expect(compileRoute(route, app).plain).toBe(true);
    const res = await run(
      route,
      new Request("http://localhost/users/7?tab=a", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "ada" }),
      }),
      { id: "7" }
    );
    expect(await res.json()).toEqual({
      params: { id: "7" },
      query: { tab: "a" },
      body: { name: "ada" },
      input: {
        params: { id: "7" },
        query: { tab: "a" },
        body: { name: "ada" },
      },
      contentType: "text/plain; charset=utf-8",
    });
  });
  test("plain routes keep the error contract for sync and async throws", async () => {
    const sync = await run(
      routeOf((api) =>
        api.get("/x", () => {
          throw new KwivaError("NOT_FOUND", "missing");
        })
      ),
      get()
    );
    expect(sync.status).toBe(404);
    expect(await sync.json()).toEqual({
      error: { code: "NOT_FOUND", message: "missing" },
    });
    const asyncThrow = await run(
      routeOf((api) =>
        api.get("/x", async () => {
          throw new KwivaError("FORBIDDEN", "nope");
        })
      ),
      get()
    );
    expect(asyncThrow.status).toBe(403);
    const thrownResponse = await run(
      routeOf((api) =>
        api.get("/x", () => {
          throw new Response("custom", { status: 418 });
        })
      ),
      get()
    );
    expect(thrownResponse.status).toBe(418);
    expect(await thrownResponse.text()).toBe("custom");
  });
});

describe("body parsing", () => {
  test("the body is read exactly once and shared by prepare, ctx.body and input", async () => {
    const request = new Request("http://localhost/x", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "ada" }),
    });
    let reads = 0;
    const json = request.json.bind(request);
    (request as unknown as { json: typeof json }).json = (...args) => {
      reads += 1;
      return json(...args);
    };
    let preparedBody: unknown;
    const contract = defineContract({
      request: {
        body: v.object({ name: v.string() }),
        prepare: (raw) => {
          preparedBody = raw.body;
          return undefined;
        },
      },
    });
    let validatedBody: unknown;
    const route = routeOf((api) =>
      api.post("/x", {
        contract,
        handler: (ctx) => {
          validatedBody = ctx.input.body;
          return ctx.body;
        },
      })
    );
    const res = await run(route, request);
    expect(reads).toBe(1);
    expect(preparedBody).toEqual({ name: "ada" });
    expect(validatedBody).toEqual({ name: "ada" });
    expect(await res.json()).toEqual({ name: "ada" });
  });
});

describe("shaping and errors", () => {
  test("contract transform + status shape the response", async () => {
    const contract = defineContract({
      response: {
        status: 201,
        transform: (row) => ({ id: (row as { id: string }).id }),
      },
    });
    const route = routeOf((api) =>
      api.post("/todos", {
        contract,
        handler: () => ({ id: "1", secret: "s3" }),
      })
    );
    const res = await run(
      route,
      new Request("http://localhost/todos", { method: "POST" })
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "1" });
  });

  test("output validation failure is a 500", async () => {
    const route = routeOf((api) =>
      api.get("/x", {
        output: v.object({ id: v.number() }),
        handler: () => ({ id: "not-a-number" }),
      })
    );
    const res = await run(route, get());
    expect(res.status).toBe(500);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      "INTERNAL"
    );
  });

  test("thrown framework errors use the contract", async () => {
    const route = routeOf((api) =>
      api.get("/x", () => {
        throw new KwivaError("NOT_FOUND", "missing");
      })
    );
    const res = await run(route, get());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: "NOT_FOUND", message: "missing" },
    });
  });

  test("a thrown Response passes through untouched", async () => {
    const route = routeOf((api) =>
      api.get("/x", () => {
        throw new Response("custom", {
          status: 404,
          headers: { "x-custom": "kept" },
        });
      })
    );
    const res = await run(route, get());
    expect(res.status).toBe(404);
    expect(res.headers.get("x-custom")).toBe("kept");
    expect(await res.text()).toBe("custom");
  });

  test("staged headers apply to helper responses", async () => {
    const route = routeOf((api) =>
      api.get("/x", (ctx) => {
        ctx.header("Set-Cookie", "a=1");
        ctx.header("Set-Cookie", "b=2");
        return ctx.json({ ok: true });
      })
    );
    const res = await run(route, get());
    expect(res.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
  });
});
