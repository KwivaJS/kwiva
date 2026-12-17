// pgvector SQL compile tests (ADR-0144): nearest ordering, distance
// projections, hybrid RRF, metric operators, scope injection and validation.
// Compilation only — PGLite does not bundle the vector extension.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { closeDatabase, configureDatabase } from "../../dialect/kysely";
import { boundOf, defineModel } from "../../model/define-model";
import type { BoundModel, ModelFields } from "../../model/define-model";
import { bindModelName, resetRegistry } from "../../model/register";
import { QueryBuilder } from "../builder";
import { compileSelect, resolveBinding } from "../compiler";
import { getDb } from "../../runtime";
import { stateOf } from "../state";
import type { RowOf } from "../../model/types";

const Doc = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    embedding: f.vector({ dimensions: 3 }).optional(),
    tenantId: f.string(),
  }),
  {
    softDelete: true,
    tenantField: "tenantId",
    search: { fields: [{ field: "title", weight: "A" }] },
  }
);

type DocFields = ModelFields<typeof Doc>;
type DocBuilder = QueryBuilder<DocFields, RowOf<DocFields>>;

function compiled(build: (qb: DocBuilder) => unknown): {
  sql: string;
  parameters: readonly unknown[];
} {
  const bound = boundOf(Doc) as BoundModel;
  const qb = build(
    new QueryBuilder<DocFields, RowOf<DocFields>>(bound)
  ) as DocBuilder;
  return compileSelect(getDb(), resolveBinding(bound), stateOf(qb)).compile();
}

describe("vector query compile", () => {
  beforeAll(() => {
    configureDatabase({ driver: "pglite" });
    bindModelName("Doc", Doc);
  });
  afterAll(async () => {
    await closeDatabase();
    resetRegistry();
  });

  test("nearest orders by cosine distance and binds the pgvector literal", () => {
    const { sql, parameters } = compiled((qb) =>
      qb.nearest((f) => f.embedding, [0.1, 0.2, 0.3])
    );
    expect(sql).toContain('"embedding" <=> $1::vector');
    expect(sql).toContain("order by");
    expect(parameters).toEqual(["[0.1,0.2,0.3]"]);
  });

  test("metric chooses the operator (l2, ip)", () => {
    expect(
      compiled((qb) =>
        qb.nearest((f) => f.embedding, [1, 2, 3], { metric: "l2" })
      ).sql
    ).toContain('"embedding" <->');
    expect(
      compiled((qb) =>
        qb.nearest((f) => f.embedding, [1, 2, 3], { metric: "ip" })
      ).sql
    ).toContain('"embedding" <#>');
  });

  test("selectDistance projects the alias", () => {
    const { sql } = compiled((qb) =>
      qb
        .selectDistance((f) => f.embedding, [1, 2, 3], { as: "score" })
        .nearest((f) => f.embedding, [1, 2, 3])
    );
    expect(sql).toContain('"embedding" <=> $1::vector as "score"');
  });

  test("hybrid search + nearest fuses with reciprocal-rank fusion", () => {
    const { sql } = compiled((qb) =>
      qb.search("graphql").nearest((f) => f.embedding, [1, 2, 3])
    );
    expect(sql).toContain('"search_vector" @@ websearch_to_tsquery');
    expect(sql).toContain("rank() over (order by ts_rank");
    expect(sql).toContain('rank() over (order by "embedding" <=>');
    expect(sql).toContain("1.0 / (60 +");
    expect(sql).toContain("order by (1.0 / (60 +");
  });

  test("tenant and soft-delete scopes apply to nearest", () => {
    const { sql, parameters } = compiled((qb) =>
      qb.tenant("t1").nearest((f) => f.embedding, [1, 2, 3])
    );
    expect(sql).toContain('"deleted_at" is null');
    expect(sql).toContain('"tenant_id" = $1');
    expect(parameters[0]).toBe("t1");
  });

  test("explicit orderBy wins over nearest ordering", () => {
    const { sql } = compiled((qb) =>
      qb.nearest((f) => f.embedding, [1, 2, 3]).orderBy((f) => f.title, "desc")
    );
    expect(sql).not.toContain("<=>");
  });

  test("dimension mismatch and non-vector fields are rejected", () => {
    expect(() =>
      compiled((qb) => qb.nearest((f) => f.embedding, [1, 2]))
    ).toThrow("3 dimensions");
    expect(() =>
      compiled((qb) => qb.nearest((f) => f.title, [1, 2, 3]))
    ).toThrow("not a vector field");
  });
});
