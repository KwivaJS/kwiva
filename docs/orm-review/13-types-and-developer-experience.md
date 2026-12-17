# 13 — Types and developer experience

**Status:** Source-verified type shapes; no type-check or editor measurements
were run in this review.

## Model typing

- Field builders carry phantom brands (`{ value, optional, hasDefault }`) so
  `defineModel` infers `RowOf`/`InputOf` without runtime cost
  (`model/fields.ts:40-107`).
- `RowOf<F>`: scalar fields (`T` or `T | undefined` when optional) plus
  belongsTo `${K}Id` and morphTo `${K}Id`/`${K}Type` (`types.ts:37-60`).
- `InputOf<F>`: required vs optional from `optional()`/`default()` (PK default
  makes it optional) (`types.ts:62-83`).
- `SystemFields<F,O>` merges injected system keys as a mapped type (deliberately
  not an intersection) (`types.ts:110-116`).
- `Model<F,S>` = `ModelCore<F>` + scope methods + constructor + phantom
  `__modelInput` (`types.ts:197-213`).
- `InstanceRow<F,R>` = row & instance API & relation handles; manyToMany handles
  are typed by `withPivot`.

Weak spots:

- `create(input: Partial<InputOf<F>>)` removes required-field checking
  (`actions/read.ts:60`, `types.ts:306`).
- `ModelRow` is inferred via `firstOrFail()`'s return type (`types.ts:220-222`).
- `Model` is invariant in its field generics, so the registry stores `object`
  and many APIs take `object`/`any` (`register.ts:8-11`).
- `where` string refs accept field keys but behave as raw columns
  (`naming.ts:54-67`).
- `withAggregate(column: string)` is untyped.
- Relation handles are typed through a conditional type on the relation builder
  (`instance/base.ts:80-86`).

## Query typing

- Chaining returns `this` for most clauses; `select` narrows the row type
  (`Pick<RowOf<F>, K>`) but the builder instance still carries `F` for methods.
- `find`, `first`, `get` return `InstanceRow<F>` (not relation-inclusive).
- `pluck`/`value` infer from the field ref.
- Joins do not extend the row type: joined columns are untyped strings.
- Raw strings fall back to `string & {}` and are effectively `unknown` at the
  call site.
- Transactions return the callback's type; the ambient transaction is not
  reflected in the type system (no `trx` parameter in `transaction(fn)`; `fn`
  takes no arguments).

## Relationship typing

- Relation names are inferred from the factory (`RelationNames<F>`).
- belongsTo FK aliases are in `RowOf`; hasMany/manyToMany do not add fields.
- Eager-loaded relation properties are **not** reflected in `InstanceRow`:
  `.with("comments").get()` still types rows without `comments`. The runtime
  adds the property. This is a type/runtime mismatch.
- `with()` accepts any string (with `RelRefArg` suggestions), so typos are not
  caught.
- Pivot payload typing exists on the handle.

## DX assessment

Strengths: Eloquent-like surface, field callbacks with IDE completion via the
field-name map, one model const for both statics and instances, automatic REST,
conventions (table/column/FK/pivot) that match Laravel mental models,
migration DSL with model-aware helpers.

Weaknesses: mutable builders make reuse surprising; string refs are a type trap;
`Partial` creates; eager-loaded properties are untyped; no `query()` entry; no
pagination helper; no public raw SQL; error messages are decent but errors are
often generic `INTERNAL` for database failures.

## Comparison summary

| System   | Idea worth taking                                               | Idea to avoid                                 |
| -------- | --------------------------------------------------------------- | --------------------------------------------- |
| Eloquent | Model conventions, scopes, instance API, relation ergonomics    | Magic/implicit global state, hidden SQL       |
| Kysely   | SQL-first types, immutable query builders, explicit compilation | Nothing; it is the compiler                   |
| Drizzle  | Transparent SQL, explicit schema, lightweight runtime           | Schema-per-table verbosity                    |
| MikroORM | Lifecycle/change-tracking rigor                                 | Unit of Work/identity map cost for a small AR |
| Prisma   | Cohesive end-to-end DX                                          | Generated client/codegen lock-in              |

## Verdict

The type foundation is good; the public types need tightening at the
create/eager-load/string-ref boundaries. **Optimize.**

Score: **7/10**.
