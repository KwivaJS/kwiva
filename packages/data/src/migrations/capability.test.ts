// The capability probe runs against whatever engine the suite is using:
// in-memory PGlite by default, or a real PostgreSQL when
// KWIVA_TEST_DATABASE_URL is set. Assertions follow the probed engine instead
// of assuming the bundled PGlite version.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { KwivaError } from "@kwivajs/core";
import { probeCapabilities, requireCapability } from "./capability";
import { setupTestDb, teardownTestDb } from "../tests/helpers";
import { getDb } from "../runtime";

describe("capability model", () => {
  beforeAll(async () => {
    await setupTestDb([]);
  });
  afterAll(teardownTestDb);

  test("probes the real engine and its extensions", async () => {
    const engine = await probeCapabilities(getDb() as never);
    expect(engine.major).toBeGreaterThanOrEqual(12);
    expect(engine.availableExtensions.has("plpgsql")).toBe(true);
    expect(["pglite", "postgres"]).toContain(engine.kind);
  });

  test("native uuidv7 capability follows the server version", async () => {
    const engine = await probeCapabilities(getDb() as never);
    const attempt = () =>
      requireCapability(engine, { minMajor: 18 }, "uuidv7()");
    if (engine.major >= 18) expect(attempt).not.toThrow();
    else expect(attempt).toThrow(KwivaError);
  });

  test("extension-backed feature honors availability", async () => {
    const engine = await probeCapabilities(getDb() as never);
    const attempt = () =>
      requireCapability(
        engine,
        { minMajor: 12, extensions: ["citext"] },
        "citext"
      );
    if (engine.availableExtensions.has("citext")) expect(attempt).not.toThrow();
    else expect(attempt).toThrow(KwivaError);
  });

  test("unsupportedBy fails for the actual driver", async () => {
    const engine = await probeCapabilities(getDb() as never);
    expect(() =>
      requireCapability(
        engine,
        { minMajor: 0, unsupportedBy: [engine.kind] },
        "x"
      )
    ).toThrow(KwivaError);
    const other = engine.kind === "pglite" ? "postgres" : "pglite";
    expect(
      requireCapability(engine, { minMajor: 0, unsupportedBy: [other] }, "x")
    ).toBe("run");
  });
});
