import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { KwivaError } from "@kwiva/core";
import { probeCapabilities, requireCapability } from "./capability";
import { setupTestDb, teardownTestDb } from "../tests/helpers";
import { getDb } from "../runtime";

describe("capability model", () => {
  beforeAll(async () => {
    await setupTestDb([]);
  });
  afterAll(teardownTestDb);

  test("probes PG18 + available extensions on the real engine", async () => {
    const engine = await probeCapabilities(getDb() as never);
    expect(engine.major).toBeGreaterThanOrEqual(18);
    expect(engine.availableExtensions.has("plpgsql")).toBe(true);
    expect(engine.kind).toBe("pglite");
  });

  test("native uuidv7 capability passes on PG18", async () => {
    const engine = await probeCapabilities(getDb() as never);
    expect(() =>
      requireCapability(engine, { minMajor: 18 }, "uuidv7()")
    ).not.toThrow();
  });

  test("extension-backed feature fails descriptively on PGLite", async () => {
    const engine = await probeCapabilities(getDb() as never);
    expect(() =>
      requireCapability(
        engine,
        { minMajor: 18, extensions: ["citext"] },
        "citext"
      )
    ).toThrow(KwivaError);
  });

  test("unsupportedBy driver fails", async () => {
    const engine = await probeCapabilities(getDb() as never);
    expect(() =>
      requireCapability(engine, { minMajor: 0, unsupportedBy: ["pglite"] }, "x")
    ).toThrow(KwivaError);
  });
});
