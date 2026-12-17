// `getKysely()` prefers the app-owned database on the ambient AppContext,
// so two apps in one process can use two different databases (R-03).

import { describe, expect, test } from "bun:test";
import { createAppContext, createLogger, runWithContext } from "@kwivajs/core";

import { getKysely, mapDbError, pgErrorCode } from "./kysely";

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

describe("driver error mapping", () => {
  test("reads the SQLSTATE from Bun's errno", () => {
    const error = Object.assign(new Error("not-null"), {
      code: "ERR_POSTGRES_SERVER_ERROR",
      errno: 23502,
    });
    expect(pgErrorCode(error)).toBe("23502");
    expect(mapDbError(error).code).toBe("VALIDATION");
  });

  test("reads the SQLSTATE from a string code", () => {
    const error = Object.assign(new Error("unique"), { code: "23505" });
    expect(mapDbError(error).code).toBe("CONFLICT");
  });

  test("does not mistake a Kwiva code for a SQLSTATE", () => {
    expect(pgErrorCode({ code: "VALIDATION" })).toBeUndefined();
    expect(pgErrorCode(new Error("plain"))).toBeUndefined();
  });
});
