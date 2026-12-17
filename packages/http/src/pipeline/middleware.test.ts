import { describe, expect, test } from "bun:test";

import { defineMiddleware } from "../middleware/define-middleware";
import { runMiddleware } from "../engine/middleware";
import type { HttpContext } from "./context";

const ctx = {} as HttpContext;

describe("runMiddleware", () => {
  test("continues when the middleware calls next()", async () => {
    const step = defineMiddleware(async (_ctx, next) => {
      await next({ user: "taylor" } as never);
    });
    expect(await runMiddleware([step], ctx)).toBeNull();
    expect((ctx as unknown as Record<string, unknown>)["user"]).toBe("taylor");
  });

  test("short-circuits with a Response", async () => {
    const step = defineMiddleware(() => new Response("stop", { status: 418 }));
    const response = await runMiddleware([step], ctx);
    expect(response?.status).toBe(418);
  });

  test("errors when the middleware neither continues nor responds", async () => {
    const step = defineMiddleware(() => undefined);
    await expect(runMiddleware([step], ctx)).rejects.toThrow(
      /without calling next/
    );
  });
});
