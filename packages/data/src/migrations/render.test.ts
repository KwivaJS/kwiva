// Drift rendering → model-derived migration source (no TODOs).
import { describe, expect, test } from "bun:test";
import { renderMigration, type DdlOp } from "./render";

const model = {
  name: "Ticket",
  table: "tickets",
  ir: {
    irVersion: 1,
    fields: {},
    relations: {},
    indexes: [],
    options: { timestamps: false, softDelete: false, audit: false },
    hooks: [],
    scopes: [],
  } as any,
};

test("createTable emits createTableForModel", () => {
  const out = renderMigration(
    [{ kind: "createTable", table: "tickets", model: "Ticket" }],
    [model]
  );
  expect(out).toContain("db.createTableForModel(Ticket)");
  expect(out).not.toContain("TODO");
});

test("addColumn emits addColumnForModel when model known", () => {
  const ops: DdlOp[] = [
    {
      kind: "addColumn",
      table: "tickets",
      column: { name: "title", type: "text", nullable: true },
    },
  ];
  const out = renderMigration(ops, [model]);
  expect(out).toContain("db.addColumnForModel(Ticket, 'title')");
  expect(out).not.toContain("TODO");
});

test("rewriteCheck emits a real op, not TODO", () => {
  const out = renderMigration(
    [
      {
        kind: "rewriteCheck",
        table: "tickets",
        column: "status",
        values: ["open", "closed"],
      },
    ],
    [model]
  );
  expect(out).toContain(
    "db.rewriteCheck('tickets', 'status', ['open', 'closed'])"
  );
  expect(out).not.toContain("TODO");
});
