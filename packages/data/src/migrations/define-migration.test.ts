// Migration DSL — Laravel parity conveniences + explicit PostgreSQL rejections.

import { describe, expect, test } from "bun:test";

import { KwivaError } from "@kwivajs/core";

import { makeTableBuilder } from "./ddl";
import { defineMigration } from "./define-migration";

function col(name: string): {
  builder: ReturnType<typeof makeTableBuilder>;
  spec: { columns: any[] };
} {
  const spec = { columns: [] as any[] };
  const builder = makeTableBuilder(spec);
  builder.addColumn(name, (c) => c.integer());
  return { builder, spec };
}

describe("defineMigration", () => {
  test("produces a named migration with optional down", () => {
    const m = defineMigration("x", () => {});
    expect(m.name).toBe("x");
    expect(m.down).toBeUndefined();
  });
});

describe("column conveniences", () => {
  test("constrained/onDelete/cascadeOnDelete record FK options", () => {
    const spec = { columns: [] as any[] };
    const t = makeTableBuilder(spec);
    t.addColumn("workspace_id", (c) =>
      c.uuid().references("workspaces", "id").cascadeOnDelete()
    );
    expect(spec.columns[0]).toMatchObject({
      references: { table: "workspaces", column: "id" },
      onDelete: "cascade",
    });
  });

  test("nullOnDelete maps to setNull", () => {
    const spec = { columns: [] as any[] };
    const t = makeTableBuilder(spec);
    t.addColumn("a", (c) => c.uuid().references("x").nullOnDelete());
    expect(spec.columns[0]).toMatchObject({ onDelete: "setNull" });
  });

  test("foreignId adds a uuid column", () => {
    const spec = { columns: [] as any[] };
    const t = makeTableBuilder(spec);
    t.foreignId("workspace_id");
    expect(spec.columns[0]).toMatchObject({
      name: "workspace_id",
      type: "uuid",
    });
  });

  test("morphs adds {name}_id + {name}_type", () => {
    const spec = { columns: [] as any[] };
    const t = makeTableBuilder(spec);
    t.morphs("attachable");
    expect(spec.columns.map((c) => c.name)).toEqual([
      "attachable_id",
      "attachable_type",
    ]);
  });

  test("uuidV7 defaults to uuidv7()", () => {
    const spec = { columns: [] as any[] };
    const t = makeTableBuilder(spec);
    t.addColumn("id", (c) => c.uuidV7());
    expect(spec.columns[0]).toMatchObject({ defaultRaw: "uuidv7()" });
  });
});

describe("PostgreSQL rejections", () => {
  test("after() throws MIGRATION", () => {
    const { spec } = col("x");
    const t = makeTableBuilder(spec);
    expect(() =>
      t.addColumn("y", (c) => (c.integer() as any).after("x"))
    ).toThrow(KwivaError);
  });

  test("first() throws MIGRATION", () => {
    const spec = { columns: [] as any[] };
    const t = makeTableBuilder(spec);
    expect(() => t.addColumn("y", (c) => (c.integer() as any).first())).toThrow(
      KwivaError
    );
  });

  test("unsigned() throws MIGRATION", () => {
    const spec = { columns: [] as any[] };
    const t = makeTableBuilder(spec);
    expect(() =>
      t.addColumn("y", (c) => (c.integer() as any).unsigned())
    ).toThrow(KwivaError);
  });
});
