// Pin the raw query runtime against the widened type (ADR-0139 D4). The
// owned engine surfaces every value of a repeated key as an array; hosts that
// collapse to the last value remain admissible by the `QueryValues` type.

import { describe, expect, test } from "bun:test";
import { createAppContext, createLogger } from "@kwivajs/core";

import { defineController } from "../controller/define-controller";
import { bootApp } from "./boot";
import { createServer } from "./server";

describe("raw query values", () => {
  test("repeated keys surface every value as an array", async () => {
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
      expect(await res.json()).toEqual({ query: { tag: ["a", "b"] } });
    } finally {
      await server.stop();
    }
  });
});
