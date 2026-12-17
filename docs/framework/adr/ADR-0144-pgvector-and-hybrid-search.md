---
title: ADR-0144 — pgvector fields and hybrid search in @kwivajs/data
status: Accepted
date: 2026-12-15
scope: @kwivajs/core, @kwivajs/data, @kwivajs/cli
---

# ADR-0144 — pgvector fields and hybrid search in @kwivajs/data

## Context

Semantic retrieval needs vector storage and nearest-neighbour ordering next to
the existing Postgres full-text search (ADR-0020, ADR-0022). Both supported
drivers are Postgres (ADR-0010), but pgvector is a contrib extension:

- PGLite (0.6.x, the dev/test driver) does **not** bundle the `vector` contrib.
  `PgliteExtension` remains `citext | btree_gist | pg_trgm`; adding pgvector
  would require a dependency upgrade, which is out of scope.
- Real Postgres can install `vector` (`CREATE EXTENSION vector`), so the feature
  must be opt-in there and never silently pretend to work on PGLite.

The migration DDL already accepts `t.vector(dimensions)`, capability detection
(`requires: { minMajor: 9, extensions: ["vector"] }`) and `using: "hnsw"`
indexes. What was missing: the IR field kind, the model helper, the migration
sugar, query clauses, and a doctor check.

## Decision

### D1 — Availability is per dialect, and PGLite is a documented no

| Driver                    | pgvector | Behaviour                                                                  |
| ------------------------- | -------- | -------------------------------------------------------------------------- |
| `pglite` (dev/test)       | no       | Capability error on vector columns/indexes; doctor reports it; suite skips |
| `postgres` + pgvector     | yes      | Full support (storage, HNSW/IVFFlat index, nearest, hybrid)                |
| `postgres` without vector | no       | Same capability error naming the available extensions                      |

No dependency changes: the vector engine stays an optional Postgres extension.
Ops are gated through the existing capability model (`CAPABILITY` KwivaError),
never by letting Postgres answer with a vague type error. A vector integration
test runs only when `KWIVA_TEST_DATABASE_URL` points at a pgvector-enabled
Postgres; on PGLite it is explicitly skipped.

### D2 — Additive IR change (MODEL_IR_VERSION stays 1)

```ts
export type FieldKind = … | "vector";

export interface FieldDefinition {
  …
  /** Vector width when `kind` is `"vector"` (`vector(n)`). */
  dimensions?: number;
}
```

- `f.vector({ dimensions })` compiles to `{ kind: "vector", dimensions }` and
  hydrates as `number[]`.
- `dimensions` is optional (an unconstrained `vector` column is legal storage);
  HNSW/IVFFlat indexes require a dimensioned column.
- Additive only: existing kinds and fields are untouched, so the IR version
  stays 1 (ADR-0009, ADR-0022 precedent).

### D3 — Dimension limits and metric

- pgvector stores up to 16,000 dimensions; HNSW and IVFFlat index up to 2,000.
  `f.vector()` validates a positive integer; the 2,000 index ceiling is
  documented and enforced by pgvector itself at index creation.
- Default metric is **cosine** (`<=>`), because embedding models commonly
  normalize to unit length and cosine ignores magnitude. `l2` (`<->`) and
  `ip` (`<#>`, negative inner product) are opt-in.
- Operator classes: `vector_cosine_ops`, `vector_l2_ops`, `vector_ip_ops`.

### D4 — Migration DSL

```ts
defineMigration("add_embeddings", (db) => {
  db.extension("vector"); // guarded CREATE EXTENSION (alias of createExtension)
  db.createTable("documents", (t) => {
    t.id();
    t.addColumn("embedding", (c) => c.vector(1536).nullable());
  });
  db.vectorIndex("documents", "embedding", { type: "hnsw", metric: "cosine" });
});
```

- `t.vector(n?)` keeps emitting `vector(n)` / `vector` with the vector
  capability requirement.
- `db.extension("vector")` is the guard; `db.createExtension("vector")` stays.
- `db.vectorIndex(table, column, { type, metric })` is sugar over
  `db.createIndex` with `using: hnsw | ivfflat` and the metric's operator
  class. `vectorIndex` inherits the capability gate (`vector` extension) and
  the `CONCURRENTLY` routing of `createIndex`.

### D5 — Query surface

All three chain on the typed builder (and therefore on the model const):

```ts
const hits = await Doc.nearest((f) => f.embedding, query, {
  metric: "cosine",
  limit: 10,
}).get();

const ranked = await Doc.selectDistance((f) => f.embedding, query, {
  as: "score",
})
  .nearest((f) => f.embedding, query)
  .get();

const hybrid = await Post.search("graphql")
  .nearest((f) => f.embedding, q)
  .get();
```

- The field must be a declared `vector` field; the embedding must be a
  non-empty finite `number[]` matching `dimensions` when declared
  (`VALIDATION` otherwise).
- Embeddings bind as text (`'[1,2,3]'::vector`), so no pgvector JS client or
  engine import is added.
- `.search(term).nearest(...)` is hybrid retrieval: the FTS predicate is the
  candidate filter and the two rankings fuse with reciprocal-rank fusion
  (Cormack et al.):

  ```text
  rrf(d) = 1 / (k + rank_fts(d)) + 1 / (k + rank_vec(d)),  k = 60
  ```

  `rank_fts` orders candidates by `ts_rank()` desc, `rank_vec` by distance
  asc; higher `rrf` wins. An explicit `.orderBy()` still overrides.

- Tenant and soft-delete scopes are applied by the grammar before the vector
  ordering, exactly as for `.search()`.
- `.selectDistance()` is projection-only; vector fields remain excluded from
  REST filters, sorts and selects (`NON_QUERYABLE_KINDS`).

### D6 — Doctor

`kwiva doctor` adds a `vector` check: when a discovered model declares a
`vector` field, it probes the engine and fails with the model names and the
available extension list when `vector` is missing (PGLite always is). With no
vector fields the check reports `no vector fields declared`.

## Rationale

- Keeping pgvector optional preserves the zero-setup PGLite default; the
  capability model already turns "engine can't do it" into an actionable error.
- Reusing Kysely's `sql` template for the operator and the text literal keeps
  the engine seal intact: no pgvector import anywhere.
- RRF needs no score normalization between FTS and vector distance, which is
  why it is the hybrid default rather than a weighted sum.

## Consequences

- Consumers compiled against the IR must tolerate `kind: "vector"` and read
  `dimensions` defensively (additive contract).
- PGLite users cannot store vectors until a pgvector-bundling PGLite exists;
  the error and doctor check say so explicitly.
- The `@kwivajs/*` graph is unchanged: `@kwivajs/data` owns all SQL.

**Related**: ADR-0009 (IR freeze), ADR-0010 (Postgres-only drivers), ADR-0020 /
ADR-0022 (FTS + search IR), ADR-0025 (numbering).
