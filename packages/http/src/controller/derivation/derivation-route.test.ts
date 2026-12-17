// Derived contracts mount on real routes: the picked sections validate the
// request and the handler context stays typed (splitInput path unchanged).

import { describe, expect, expectTypeOf, test } from "bun:test";

import { createAppContext, createLogger } from "@kwivajs/core";
import * as v from "valibot";

import { defineContract, defineController, pick } from "../index";
import { bootApp } from "../../server/boot";
import { createServer } from "../../server/server";

function testApp() {
  const logger = createLogger({ level: "error" });
  return createAppContext({} as never, {}, { started: true }, {}, {}, logger);
}

function boot(name: string, controller: ReturnType<typeof defineController>) {
  const server = createServer({ port: 0 });
  bootApp(server, { appCtx: testApp(), controllers: [{ name, controller }] });
  return server;
}

describe("derived contracts on routes", () => {
  test("a picked contract types the handler and validates the request", async () => {
    const base = defineContract({
      request: {
        body: v.object({ title: v.string(), secret: v.string() }),
        params: v.object({ id: v.string() }),
        query: v.object({ q: v.string() }),
      },
    });
    const derived = pick(base, { body: ["title"], params: ["id"] });
    const controller = defineController({
      routes: (api) => {
        api.patch("/todos/:id", {
          contract: derived,
          handler: (ctx) => {
            expectTypeOf(ctx.input.body).toEqualTypeOf<{ title: string }>();
            expectTypeOf(ctx.input.params.id).toEqualTypeOf<string>();
            return { id: ctx.input.params.id, title: ctx.input.body.title };
          },
        });
      },
    });
    const server = boot("DerivedController", controller);

    const res = await server.handle(
      new Request("http://localhost/todos/7", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "ada", secret: "ignored" }),
      })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "7", title: "ada" });
  });
});
