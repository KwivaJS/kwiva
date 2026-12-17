// `upsert` behavior: tenant safety (a tenant-scoped write that carries no
// tenant must throw instead of falling back to an unscoped lookup) and race
// safety (concurrent upserts on one unique key leave exactly one row).

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { KwivaError } from "@kwivajs/core";

import { defineModel } from "../model/define-model";
import { setupTestDb, teardownTestDb, truncateAll } from "../tests/helpers";
import { upsert } from "./db";

const TenantThing = defineModel(
  (f) => ({ id: f.id(), name: f.string(), tenantId: f.uuid() }),
  { tenantField: "tenantId" }
);

const UpsertThing = defineModel((f) => ({
  id: f.id(),
  slug: f.string().unique(),
  value: f.integer().default(0),
}));

describe("upsert tenant safety", () => {
  test("D-7 throws when neither match nor values carries the tenant", async () => {
    const error = await upsert(
      TenantThing,
      { name: "same" },
      { name: "other" }
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(KwivaError);
    expect((error as KwivaError).code).toBe("VALIDATION");
    expect((error as KwivaError).message).toMatch(/tenantId/);
  });
});

describe("upsert race safety", () => {
  beforeAll(async () => {
    await setupTestDb([{ name: "UpsertThing", model: UpsertThing }]);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("concurrent upserts on one unique key leave exactly one row", async () => {
    const attempts = 10;
    const results = await Promise.allSettled(
      Array.from({ length: attempts }, (_, n) =>
        upsert(UpsertThing, { slug: "same" }, { slug: "same", value: n })
      )
    );

    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );
    // The loser retries inside its transaction and normally absorbs the
    // conflict; at worst one call may still surface it.
    expect(rejected.length).toBeLessThanOrEqual(1);
    for (const result of rejected) {
      expect(result.reason).toBeInstanceOf(KwivaError);
      expect((result.reason as KwivaError).code).toBe("CONFLICT");
    }
    expect(await UpsertThing.count()).toBe(1);
  });
});
