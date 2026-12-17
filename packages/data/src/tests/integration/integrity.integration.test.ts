// Data-layer integrity regressions: transactional instance writes, dirty
// diffing, one primary-key resolver, tenant scoping and savepoint callbacks.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import {
  flushTransactionRollback,
  onTransactionCommit,
  runInTransaction,
} from "@kwivajs/core";

import { defineModel } from "../../model/define-model";
import { boundOf } from "../../model/register";
import { getDb, transaction, upsert } from "../../runtime";
import { ALL_FIXTURES, Post } from "../fixtures/models";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

const Money = defineModel(
  (f) => ({ id: f.id(), label: f.string(), amount: f.bigint().optional() }),
  {}
);

const UuidId = defineModel((f) => ({ id: f.uuid(), name: f.string() }), {});

const Coded = defineModel((f) => ({ code: f.uuid(), name: f.string() }), {
  primaryKey: "code",
});

const ColumnTenant = defineModel(
  (f) => ({ id: f.id(), name: f.string(), tenantId: f.uuid() }),
  { tenantField: "tenant_id" }
);

const BrokenTenant = defineModel((f) => ({ id: f.id(), name: f.string() }), {
  tenantField: "missing",
});

const TenantBox = defineModel(
  (f) => ({
    id: f.id(),
    name: f.string(),
    tenantId: f.uuid(),
    items: f.hasMany("tenantItem"),
  }),
  { tenantField: "tenantId" }
);

const TenantItem = defineModel(
  (f) => ({
    id: f.id(),
    name: f.string(),
    tenantId: f.uuid(),
    box: f.belongsTo("tenantBox"),
  }),
  { tenantField: "tenantId" }
);

const Mutated = defineModel((f) => ({ id: f.id(), name: f.string() }), {
  mutators: { name: (value) => `${String(value)}!` },
});

const Hooked = defineModel((f) => ({ id: f.id(), name: f.string() }), {});
Hooked.hook("afterSave", () => {
  throw new Error("afterSave boom");
});

const MODELS = [
  ...ALL_FIXTURES,
  { name: "Money", model: Money },
  { name: "UuidId", model: UuidId },
  { name: "Coded", model: Coded },
  { name: "ColumnTenant", model: ColumnTenant },
  { name: "BrokenTenant", model: BrokenTenant },
  { name: "TenantBox", model: TenantBox },
  { name: "TenantItem", model: TenantItem },
  { name: "Mutated", model: Mutated },
  { name: "Hooked", model: Hooked },
] as Array<{ name: string; model: object }>;

function tableOf(model: object): string {
  const table = boundOf(model)?.table;
  if (table === undefined) throw new Error("model is not registered");
  return table;
}

interface Saved {
  save(): Promise<unknown>;
}

describe("data integrity", () => {
  beforeAll(async () => {
    await setupTestDb(MODELS);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("save() diffs bigint values without JSON.stringify", async () => {
    const money = await Money.create({ label: "m", amount: 1n } as never);
    (money as unknown as { amount: bigint }).amount = 2n;
    await (money as unknown as Saved).save();
    const id = (money as unknown as { id: string }).id;
    expect(await Money.findOrFail(id)).not.toBeNull();
  });

  test("an undefined field is unset, not an empty UPDATE", async () => {
    const post = await Post.create({ title: "U", body: "kept" } as never);
    (post as unknown as { body: unknown }).body = undefined;
    await (post as unknown as Saved).save();
    const id = (post as unknown as { id: string }).id;
    const reloaded = await Post.findOrFail(id);
    expect((reloaded as unknown as { body: string }).body).toBe("kept");
  });

  test("prepareWrite runs on update and once for firstOrNew", async () => {
    const row = await Mutated.create({ name: "a" } as never);
    expect((row as unknown as { name: string }).name).toBe("a!");
    (row as unknown as { name: string }).name = "b";
    await (row as unknown as Saved).save();
    const id = (row as unknown as { id: string }).id;
    expect((await Mutated.findOrFail(id)) as unknown).toMatchObject({
      name: "b!",
    });
    const draft = await Mutated.firstOrNew({ name: "c" });
    await (draft as unknown as Saved).save();
    const draftId = (draft as unknown as { id: string }).id;
    expect((await Mutated.findOrFail(draftId)) as unknown).toMatchObject({
      name: "c!",
    });
  });

  test("a throwing afterSave hook rolls the insert back", async () => {
    await expect(
      Hooked.create({ name: "boom" } as never)
    ).rejects.toMatchObject({ code: "INTERNAL" });
    expect(await Hooked.count()).toBe(0);
  });

  test("f.uuid() used as id is promoted, never overwritten", async () => {
    const ir = boundOf(UuidId)?.ir;
    expect(ir?.fields["id"]?.kind).toBe("uuid");
    expect(ir?.fields["id"]?.primaryKey).toBe(true);
    const id = crypto.randomUUID();
    const row = await UuidId.create({ id, name: "u" } as never);
    expect((row as unknown as { id: string }).id).toBe(id);
  });

  test("options.primaryKey is honoured by reads, writes and relations", async () => {
    const code = crypto.randomUUID();
    const row = await Coded.create({ code, name: "c" } as never);
    (row as unknown as { name: string }).name = "d";
    await (row as unknown as Saved).save();
    const found = await Coded.findOrFail(code);
    expect((found as unknown as { name: string }).name).toBe("d");
  });

  test("options.primaryKey must name a field", () => {
    expect(() =>
      defineModel((f) => ({ name: f.string() }), { primaryKey: "missing" })
    ).toThrow(/primaryKey/);
  });

  test("tenantField resolves a column spelling", async () => {
    const acme = crypto.randomUUID();
    const other = crypto.randomUUID();
    const scoped = ColumnTenant as unknown as {
      tenant(id: string): {
        create(v: unknown): Promise<unknown>;
        get(): Promise<unknown[]>;
      };
    };
    await scoped.tenant(acme).create({ name: "A" });
    await scoped.tenant(other).create({ name: "B" });
    expect((await scoped.tenant(acme).get()).length).toBe(1);
    expect((await scoped.tenant(crypto.randomUUID()).get()).length).toBe(0);
  });

  test("an unresolvable tenantField fails loudly", async () => {
    await expect(BrokenTenant.get()).rejects.toThrow(/tenantField/);
  });

  test("lazy relation loads inherit the parent tenant", async () => {
    const acme = crypto.randomUUID();
    const other = crypto.randomUUID();
    const boxId = crypto.randomUUID();
    await getDb()
      .insertInto(tableOf(TenantBox))
      .values({ id: boxId, name: "box", tenant_id: acme })
      .execute();
    await getDb()
      .insertInto(tableOf(TenantItem))
      .values([
        {
          id: crypto.randomUUID(),
          name: "A",
          tenant_id: acme,
          box_id: boxId,
        },
        {
          id: crypto.randomUUID(),
          name: "B",
          tenant_id: other,
          box_id: boxId,
        },
      ])
      .execute();
    const box = await TenantBox.where("id", boxId).first();
    const loaded = await (
      box as unknown as {
        items: { load(): Promise<Array<{ name: string }>> };
      }
    ).items.load();
    expect(loaded.map((item) => item.name)).toEqual(["A"]);
  });

  test("upsert includes the tenant in the lookup", async () => {
    const acme = crypto.randomUUID();
    const other = crypto.randomUUID();
    await upsert(TenantBox, { name: "same" }, { tenantId: acme });
    await upsert(TenantBox, { name: "same" }, { tenantId: other });
    await upsert(TenantBox, { name: "same" }, { tenantId: acme });
    expect(await TenantBox.tenant(acme).count()).toBe(1);
    expect(await TenantBox.tenant(other).count()).toBe(1);
  });
});

describe("savepoint callbacks", () => {
  beforeAll(async () => {
    await setupTestDb(MODELS);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("a rolled-back savepoint drops its commit callbacks", async () => {
    const seen: string[] = [];
    await transaction(async () => {
      await transaction(async () => {
        onTransactionCommit(() => {
          seen.push("inner");
        });
        throw new Error("rollback savepoint");
      }).catch(() => undefined);
    });
    expect(seen).toEqual([]);
  });

  test("a committed savepoint defers callbacks to the outer commit", async () => {
    const seen: string[] = [];
    await transaction(async () => {
      await transaction(async () => {
        onTransactionCommit(() => {
          seen.push("inner");
        });
      });
      expect(seen).toEqual([]);
    });
    expect(seen).toEqual(["inner"]);
  });

  test("a core scope without an ambient transaction is joined, not committed", async () => {
    const seen: string[] = [];
    await runInTransaction("external", async () => {
      await transaction(async () => {
        onTransactionCommit(() => {
          seen.push("inner");
        });
      });
      // The outer scope rolls back: the inner callback must not have run.
      await flushTransactionRollback();
    });
    expect(seen).toEqual([]);
  });
});
