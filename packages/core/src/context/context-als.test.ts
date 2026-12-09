// Ambient app-context scope — lexical, async-safe, no globals.

import { describe, expect, test } from "bun:test";

import { createAppContext } from "./context";
import { currentContext, hasContextScope, runWithContext } from "./context-als";
import { createLogger } from "../logger/logger";

function ctx(name: string) {
  return createAppContext(
    {},
    { name },
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

describe("runWithContext", () => {
  test("currentContext is undefined outside any scope", () => {
    expect(currentContext()).toBeUndefined();
    expect(hasContextScope()).toBe(false);
  });

  test("exposes the context synchronously and across awaits", async () => {
    const app = ctx("outer");
    await runWithContext(app, async () => {
      expect(hasContextScope()).toBe(true);
      expect(currentContext()).toBe(app);
      await Promise.resolve();
      expect(currentContext()).toBe(app);
    });
  });

  test("nested scopes restore the outer context", () => {
    const outer = ctx("outer");
    const inner = ctx("inner");
    runWithContext(outer, () => {
      expect(currentContext()).toBe(outer);
      runWithContext(inner, () => {
        expect(currentContext()).toBe(inner);
      });
      expect(currentContext()).toBe(outer);
    });
    expect(currentContext()).toBeUndefined();
  });
});
