// Attributes + model behavior — casts, accessors, mutators, observers, and
// global scopes (10-database.md#attributes / #hooks / #scopes).

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { defineModel } from "../../model/define-model";
import { sql } from "../../dialect/kysely";
import { getDb } from "../../runtime";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

type AnyRow = Record<string, unknown>;

const observed: string[] = [];

const Widget = defineModel(
  (f) => ({
    id: f.id(),
    label: f.string(),
    status: f.string(),
    meta: f.string().optional(),
    tags: f.string().optional(),
    views: f.string().optional(),
  }),
  {
    timestamps: true,
    casts: { meta: "json", tags: "array", views: "int" },
    accessors: {
      shout: (row) => String(row["label"]).toUpperCase(),
    },
    mutators: {
      label: (value) => String(value).trim(),
    },
    globalScopes: [(q) => q.where("status", "active")],
  }
);

describe("model attributes", () => {
  beforeAll(async () => {
    await setupTestDb([{ name: "Widget", model: Widget }]);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("accessors surface on the instance and in toJSON", async () => {
    const widget = await Widget.create({ label: "gauge", status: "active" });
    const row = widget as unknown as AnyRow;
    expect(row.shout).toBe("GAUGE");
    expect((widget as unknown as { toJSON(): AnyRow }).toJSON()["shout"]).toBe(
      "GAUGE"
    );
  });

  test("mutators normalize input on write", async () => {
    const widget = await Widget.create({
      label: "  gauge  ",
      status: "active",
    });
    expect((widget as unknown as AnyRow).label).toBe("gauge");
    const raw = (await sql`SELECT label FROM widgets`.execute(
      getDb()
    )) as unknown as {
      rows: Array<{ label: string }>;
    };
    expect(raw.rows[0]!.label).toBe("gauge");
  });

  test("json + array casts round-trip through the column", async () => {
    const widget = await Widget.create({
      label: "gauge",
      status: "active",
      meta: { unit: "psi" },
      tags: ["a", "b"],
    } as never);
    const row = widget as unknown as AnyRow;
    expect(row.meta).toEqual({ unit: "psi" });
    expect(row.tags).toEqual(["a", "b"]);
    const raw = (await sql`SELECT meta, tags FROM widgets`.execute(
      getDb()
    )) as unknown as {
      rows: Array<{ meta: string; tags: string }>;
    };
    expect(JSON.parse(raw.rows[0]!.meta)).toEqual({ unit: "psi" });
    expect(raw.rows[0]!.tags).toBe('["a","b"]');
  });

  test("read casts coerce stored text", async () => {
    const widget = await Widget.create({ label: "gauge", status: "active" });
    const id = (widget as unknown as AnyRow).id as string;
    await sql`UPDATE widgets SET views = '42' WHERE id = ${id}`.execute(
      getDb()
    );
    const reloaded = await Widget.findOrFail(id);
    expect((reloaded as unknown as AnyRow).views).toBe(42);
  });

  test("observers merge into the lifecycle hooks", async () => {
    observed.length = 0;
    Widget.observe({
      afterCreate: (_ctx, payload) => {
        observed.push(String((payload as AnyRow).label));
      },
    });
    expect(Widget.ir.hooks.some((hook) => hook.name === "afterCreate")).toBe(
      true
    );
    await Widget.create({ label: "gauge", status: "active" });
    expect(observed).toEqual(["gauge"]);
  });

  test("global scopes filter reads and opt out on demand", async () => {
    await Widget.create({ label: "on", status: "active" });
    await Widget.create({ label: "off", status: "archived" });
    expect((await Widget.all()).length).toBe(1);
    expect((await Widget.withoutGlobalScopes().get()).length).toBe(2);
    expect(await Widget.count()).toBe(1);
  });

  test("global scopes constrain writes", async () => {
    await Widget.create({ label: "on", status: "active" });
    await Widget.create({ label: "off", status: "archived" });
    await Widget.where("label", "off").delete();
    const rows = (await sql`SELECT status FROM widgets order by status`.execute(
      getDb()
    )) as unknown as { rows: Array<{ status: string }> };
    expect(rows.rows.map((row) => row.status)).toEqual(["active", "archived"]);
    await Widget.withoutGlobalScopes().where("label", "off").delete();
    expect(await Widget.withoutGlobalScopes().count()).toBe(1);
  });
});
