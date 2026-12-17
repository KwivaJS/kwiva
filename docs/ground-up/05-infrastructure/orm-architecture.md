# ORM architecture

> Greenfield KwivaORM design, independent of the current implementation.
> Current state: `01-current-state/orm-analysis.md`.

## 1. Identity

KwivaORM is a **typed query builder with model ergonomics**, not an active-record
framework that happens to have a query builder.

- The model is metadata + a thin instance wrapper.
- Queries are values that compile to SQL through Kysely.
- Relations are explicit objects with explicit loading.
- Persistence is one well-defined path, not distributed across instance methods.

The Eloquent/Lucid lessons adopted are ergonomics (model DSL, relations, scopes,
serialization), not coupling (the model as schema, repository, serializer and
lifecycle owner).

## 2. Layers

```
schema DSL (defineModel / field builders / relations)
        │  compile once
        ▼
Model IR (frozen, in core)
        │
        ▼
Query state (immutable)  ──────►  Compiler (Kysely)  ──►  Executor (driver)
        ▲                                                     │
        │                                                     ▼
Relations planner ◄──── Hydrator (row → instance) ◄──── Rows
                              │
                              ▼
                         Serializer (resource)
```

Each layer has one job and a testable interface.

## 3. Model definition

```ts
export const Post = defineModel(
  "post",
  (f) => ({
    id: f.id(),
    title: f.string(),
    body: f.text(),
    publishedAt: f.dateTime().nullable(),
    author: f.belongsTo(() => User, { onDelete: "cascade" }),
    comments: f.hasMany(() => Comment),
    tags: f.manyToMany(() => Tag),
  }),
  {
    softDelete: true,
    timestamps: true,
    search: { fields: ["title", "body"] },
  }
);
```

Rules:

- The DSL output compiles to IR once (no runtime reflection).
- System fields are injected and **actually maintained** (timestamps, soft
  delete). Anything declared must be implemented or not declared.
- Options are explicit; no dead options (`audit` must either be implemented or
  removed).
- Casts/accessors/mutators are a small closed set, documented.
- Model name binds to a table by convention (`snake_case(plural(name))`) and can be overridden.

## 4. Query architecture

```ts
const rows = await Post.query()
  .where("publishedAt", "<", now)
  .whereHas("comments", (q) => q.where("approved", true))
  .with("author", (q) => q.select("id", "name"))
  .orderBy("title")
  .limit(20)
  .get();
```

- Immutable state; each call returns a new builder (thin clone).
- One grammar per dialect, but only Postgres in v1.
- `where` overloads are typed against the row.
- Eager loading supports per-relation constraints.
- Aggregates, pagination, chunkById/cursor, transactions, raw escape hatch (`sql`).
- Bulk operations go through the same state and hook policy (documented).
- Every terminal action returns typed rows/instances, never `any`.

## 5. Relations

| Kind                    | Query plan                 | Pivot write               |
| ----------------------- | -------------------------- | ------------------------- |
| belongsTo               | batched whereIn            | associate/dissociate      |
| hasOne / hasMany        | batched inverse FK         | create/save               |
| manyToMany              | pivot batch + target batch | attach/detach/sync/toggle |
| through                 | two batched reads          | read-only                 |
| morphTo                 | batched per type           | associate                 |
| morphMany / morphToMany | batched                    | attach                    |

Rules:

- Every relation type is fully implemented or absent from the DSL; no silent gaps.
- Soft-delete and tenant scopes apply consistently to direct and pivot relations.
- Nested eager loading works through every relation kind.
- Pivot columns are accessible through a typed pivot object.

## 6. Instances and persistence

Instances wrap a row and expose persistence:

```ts
const post = await Post.findOrFail(id);
post.title = "New";
await post.save();
```

- Dirty tracking is explicit (snapshot + diff).
- One save path; no hidden transaction per statement (transaction when the
  caller asks or when the operation is multi-statement).
- Hooks: `beforeSave`, `afterSave`, `beforeDelete`, `afterDelete` and the
  find hooks actually dispatched. Bulk operations document which hooks run.
- No audit columns unless implemented.

## 7. Migrations

- `defineMigration` DSL (keep).
- Ledger with batch semantics (keep).
- Generation is a **real diff**: add/drop/rename columns and indexes, FK drift,
  enum drift, search vector; pivot tables; unique generated names or a
  timestamp-based name.
- Down migrations are required for generated migrations, or explicitly marked irreversible.
- Batch rollback is all-or-nothing per batch.
- Capability gating stays (Postgres versions/extensions).

## 8. Serialization

- `toJSON` from a declared resource, not from whatever enumerable properties exist.
- Hidden/visible/appends are explicit.
- Relation serialization only when loaded.

## 9. Search

- Postgres FTS stays (generated column + GIN).
- `searchAcross` uses one query per model in parallel or a union, with bounded rows.
- The search config validates language and fields.

## 10. REST generation

- Correct parser: field names mapped to columns, operators applied, grouping preserved, metadata count scoped.
- Resource schemas are real validation, not identity placeholders.
- Permissions, tenant and soft-delete applied consistently.
- Or: remove auto-REST from v1 and keep it as a documented recipe.

## 11. Type strategy

- `RowOf`/`InputOf`/`RelationNames` as today, but capped: no more than three
  mapped intersections in a public alias.
- The model type is derived from the builder, not restated (`ModelCore` drift is removed).
- Registry uses a variance-friendly interface, not `object`.
- Type tests for every public alias.

## 12. v1 scope (P0/P1)

- P0: DSL, IR, query builder, compiler, executor, hydration, belongsTo/hasMany/manyToMany, migrations ledger + real diff, transactions, soft delete.
- P1: through, morph relations, pivot API, search, factories, seeders.
- P2: auto-REST generation (only if the parser is correct), multi-dialect.
- Defer: polymorphic aggregation edge cases, observers, global scopes beyond soft delete/tenant.

## 13. Comparison

| Concern    | Eloquent                   | Lucid          | KwivaORM (proposed)      |
| ---------- | -------------------------- | -------------- | ------------------------ |
| Model      | active record + metadata   | active record  | metadata + thin instance |
| Query      | builder behind model       | builder        | builder-first, immutable |
| Relations  | rich, magic                | rich           | explicit, complete       |
| Types      | dynamic                    | typed-ish      | end-to-end typed         |
| SQL        | hidden                     | Knex           | Kysely, explicit         |
| Migrations | schema builder + diff-less | schema builder | diff-based               |
