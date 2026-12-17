// Chain runner: one `next` closure per request, pre-pass semantics.

import { describe, expect, test } from "bun:test";

import {
  defineMiddleware,
  type Middleware,
} from "../middleware/define-middleware";
import type { HttpContext } from "../pipeline/context";
import { runChain } from "./chain";

const ctx = {} as HttpContext;

describe("runChain", () => {
  test("continues when the middleware calls next()", async () => {
    const step = defineMiddleware(async (_ctx, next) => {
      await next({ user: "taylor" } as never);
    });
    expect(await runChain([step], ctx)).toBeNull();
    expect((ctx as unknown as Record<string, unknown>)["user"]).toBe("taylor");
  });

  test("allocates ONE next closure for the whole chain", async () => {
    const seen: unknown[] = [];
    const capture = (): Middleware =>
      defineMiddleware((_ctx, next) => {
        seen.push(next);
        return next();
      });
    await runChain([capture(), capture(), capture()], ctx);
    expect(seen).toHaveLength(3);
    expect(seen[0]).toBe(seen[1]);
    expect(seen[1]).toBe(seen[2]);
  });

  test("sync middleware settle without a microtask; thenables are awaited", async () => {
    const order: string[] = [];
    const sync = defineMiddleware((_ctx, next) => {
      order.push("sync");
      return next();
    });
    const thenable = defineMiddleware((_ctx, next) => {
      order.push("thenable:start");
      return Promise.resolve().then(() => {
        order.push("thenable:end");
        return next();
      });
    });
    // A non-Promise thenable must be awaited too (query builders).
    const custom = defineMiddleware((_ctx, next) => {
      order.push("custom:start");
      return {
        then(resolve: (value: unknown) => void) {
          order.push("custom:end");
          resolve(next());
        },
      } as never;
    });
    await runChain([sync, thenable, custom], ctx);
    expect(order).toEqual([
      "sync",
      "thenable:start",
      "thenable:end",
      "custom:start",
      "custom:end",
    ]);
  });

  test("short-circuits with a Response and skips the rest", async () => {
    let reached = false;
    const stop = defineMiddleware(() => new Response("stop", { status: 418 }));
    const after = defineMiddleware((_ctx, next) => {
      reached = true;
      return next();
    });
    const response = await runChain([stop, after], ctx);
    expect(response?.status).toBe(418);
    expect(reached).toBe(false);
  });

  test("post-next work runs immediately and does not end the chain", async () => {
    const order: string[] = [];
    const first = defineMiddleware(async (_ctx, next) => {
      await next();
      order.push("first:after");
    });
    const second = defineMiddleware((_ctx, next) => {
      order.push("second");
      return next();
    });
    await runChain([first, second], ctx);
    // Pre-pass semantics: next() continues the loop only when the step
    // returns, so post-next code runs before the following middleware.
    expect(order).toEqual(["first:after", "second"]);
  });

  test("neither next() nor a Response is a programming error", async () => {
    const step = defineMiddleware(() => undefined);
    await expect(runChain([step], ctx)).rejects.toThrow(/without calling next/);
  });
});
