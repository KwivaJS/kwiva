// Pin the raw query runtime against the widened type (ADR-0139 D4). The pinned
// Elysia beta parse collapses repeated keys to the last value; the adapter
// type still admits arrays for hosts/versions that surface them.

import { describe, expect, test } from "bun:test";
import { createAppContext, createLogger } from "@kwiva/core";

import { defineController } from "../controller/define-controller";
import { bootApp } from "./boot";
import { createServer } from "./server";

describe("raw query values", () => {
  test("repeated keys collapse to the last value in Elysia 2 beta", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/query", (ctx) => ({ query: ctx.query }));
      },
    });
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: createAppContext(
        {} as never,
        {},
        {},
        {},
        {},
        createLogger({ level: "error" })
      ),
      controllers: [{ name: "QueryController", controller }],
    });
    try {
      const res = await server.handle(
        new Request("http://localhost/query?tag=a&tag=b")
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ query: { tag: "b" } });
    } finally {
      await server.stop();
    }
  });
});
