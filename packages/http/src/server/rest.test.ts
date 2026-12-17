// Auto-REST mounting: generated model routes join the manifest and stay
// closed to anonymous requests.

import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger } from "@kwivajs/core";
import { defineModel, resetRegistry } from "@kwivajs/data";

import { bootApp } from "./boot";
import { createServer } from "./server";

function appCtx() {
  const logger = createLogger({ level: "error" });
  return createAppContext({} as never, {}, {}, {}, {}, logger);
}

describe("auto-REST mounting", () => {
  test("generated routes are part of the manifest", () => {
    resetRegistry();
    try {
      const Todo = defineModel((f) => ({ id: f.id(), title: f.string() }), {
        name: "Todo",
      });
      const server = createServer({ port: 0 });
      const manifest = bootApp(server, {
        appCtx: appCtx(),
        models: [Todo as unknown as object],
        openAPI: false,
      });
      expect(manifest.map((route) => route.routeId)).toEqual([
        "Todo.list",
        "Todo.get",
        "Todo.create",
        "Todo.update",
        "Todo.remove",
      ]);
    } finally {
      resetRegistry();
    }
  });

  test("an access contributor is consulted per request", async () => {
    resetRegistry();
    try {
      const Todo = defineModel((f) => ({ id: f.id(), title: f.string() }), {
        name: "Todo",
      });
      const seen: object[] = [];
      const server = createServer({ port: 0 });
      bootApp(server, {
        appCtx: appCtx(),
        models: [Todo as unknown as object],
        openAPI: false,
        autoRestAccess: (input) => {
          seen.push(input.model);
          return { fieldPolicy: { can: () => false } };
        },
      });
      const res = await server.handle(
        new Request("http://localhost/api/todos")
      );
      expect(res.status).toBe(401);
      expect(seen).toEqual([Todo as unknown as object]);
    } finally {
      resetRegistry();
    }
  });

  test("anonymous requests are rejected", async () => {
    resetRegistry();
    try {
      const Todo = defineModel((f) => ({ id: f.id(), title: f.string() }), {
        name: "Todo",
      });
      const server = createServer({ port: 0 });
      bootApp(server, {
        appCtx: appCtx(),
        models: [Todo as unknown as object],
        openAPI: false,
      });
      const res = await server.handle(
        new Request("http://localhost/api/todos")
      );
      expect(res.status).toBe(401);
    } finally {
      resetRegistry();
    }
  });
});
