// `getKysely()` prefers the app-owned database on the ambient AppContext,
// so two apps in one process can use two different databases (R-03).

import { describe, expect, test } from "bun:test";
import { createAppContext, createLogger, runWithContext } from "@kwiva/core";

import { getKysely } from "./kysely";

function contextWith(database: unknown) {
  const context = createAppContext(
    {} as never,
    {},
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
  (context as { database?: unknown }).database = database;
  return context;
}

describe("getKysely app-owned database", () => {
  test("resolves the handle from the current app context", async () => {
    const first = { marker: "first" } as never;
    const second = { marker: "second" } as never;
    await runWithContext(contextWith(first), async () => {
      expect(getKysely()).toBe(first);
    });
    await runWithContext(contextWith(second), async () => {
      expect(getKysely()).toBe(second);
    });
  });
});
