// Composite runtime scope: one ALS entry, nested derive/restore.

import { describe, expect, test } from "bun:test";

import { createLogger } from "../logger/logger";
import { createAppContext } from "./context";
import { currentScope, deriveScope, runWithScope } from "./scope";
import type { RuntimeScope } from "./scope";

function app(name: string) {
  return createAppContext(
    {},
    { name },
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

function base(tenant: string): RuntimeScope {
  return { app: app("app"), tenant };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("runtime scope", () => {
  test("is undefined outside any scope", () => {
    expect(currentScope()).toBeUndefined();
  });

  test("exposes the whole composite synchronously and across awaits", async () => {
    const request = new Request("http://localhost/posts");
    const scope: RuntimeScope = {
      app: app("app"),
      request,
      tenant: "acme",
      auth: { user: null },
      transaction: { id: "tx1", commits: [], rollbacks: [] },
    };
    await runWithScope(scope, async () => {
      const current = currentScope();
      expect(current?.app).toBe(scope.app);
      expect(current?.request).toBe(request);
      expect(current?.tenant).toBe("acme");
      expect(current?.auth).toEqual({ user: null });
      expect(current?.transaction?.id).toBe("tx1");
      await tick();
      expect(currentScope()?.tenant).toBe("acme");
    });
    expect(currentScope()).toBeUndefined();
  });

  test("nested scopes restore the outer scope", () => {
    runWithScope(base("outer"), () => {
      expect(currentScope()?.tenant).toBe("outer");
      runWithScope(base("inner"), () => {
        expect(currentScope()?.tenant).toBe("inner");
      });
      expect(currentScope()?.tenant).toBe("outer");
    });
  });

  test("concurrent async scopes stay isolated", async () => {
    await runWithScope(base("outer"), async () => {
      await Promise.all([
        runWithScope(base("a"), async () => {
          await tick();
          expect(currentScope()?.tenant).toBe("a");
        }),
        runWithScope(base("b"), async () => {
          await tick();
          expect(currentScope()?.tenant).toBe("b");
        }),
      ]);
      expect(currentScope()?.tenant).toBe("outer");
    });
  });

  test("deriveScope merges overrides without mutating the base", () => {
    runWithScope(base("outer"), () => {
      const derived = deriveScope({ auth: { user: { id: "u1" } } });
      expect(derived.tenant).toBe("outer");
      expect(derived.auth?.user).toEqual({ id: "u1" });
      expect(currentScope()?.auth).toBeUndefined();
      runWithScope(derived, () => {
        expect(currentScope()?.auth?.user).toEqual({ id: "u1" });
      });
      expect(currentScope()?.auth).toBeUndefined();
    });
  });

  test("deriveScope accepts an explicit base and throws without one", () => {
    const derived = deriveScope({ tenant: "explicit" }, base("ignored"));
    expect(derived.tenant).toBe("explicit");
    expect(() => deriveScope({ tenant: "nowhere" })).toThrow(
      /requires an active runtime scope/
    );
  });

  test("scope records are frozen per entry", () => {
    runWithScope(base("outer"), () => {
      expect(Object.isFrozen(currentScope())).toBe(true);
      expect(Object.isFrozen(deriveScope({ tenant: "inner" }))).toBe(true);
    });
  });
});
