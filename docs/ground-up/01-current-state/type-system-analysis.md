# TypeScript type-system analysis (current state)

> How the framework uses TypeScript today, verified from source.

## 1. Compiler configuration (Verified)

Root `tsconfig.json`: `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`,
`isolatedModules`, `moduleResolution: bundler`, `customConditions: ["bun"]`,
`noEmit`, target/module ESNext, JSX react-jsx, `types: ["bun"]`.
Packages extend it for declaration builds (`tsconfig.package.json`).

This is a strong baseline: strict null checks and indexed access are enforced.

## 2. Techniques in use

### Branded phantom fields

Field and relation builders carry `__brand` records (`data/src/model/fields.ts:40-47`),
so the DSL's output type encodes optional/default/relation kinds without runtime fields.

### Mapped and conditional types

- `RowOf` / `InputOf`: key remapping, optionality by field brand, FK alias synthesis
  for belongsTo/morphTo (`data/src/model/types.ts:38-83`).
- `SystemFields` is a single mapped type deliberately avoiding intersections
  (`types.ts:105-116`).
- `SystemKeys`, `ScopeMapOf`, `RelationNames` extract from the field record.

### Intersection-composed public types

`Model<F,S>` = core query surface + phantom input + hook/index/unique markers +
mapped scopes + constructor + `bindName` (`types.ts:197-213`). `InstanceRow`
intersects the row with persistence and relation handles (`instance/base.ts:57-87`).

### Declaration merging and runtime augmentation

- `QueryBuilder`'s fluent surface is merged from interfaces and assigned at runtime
  (`data/src/query/builder.ts:100-126`).
- `ClientRegister` is augmented by generated code (`cli/src/codegen/route-tree.ts:307-311`).
- `ModelRegistry` is app-augmentable for relation-target autocompletion
  (`data/src/model/registry.ts:15-25`).

### Route contract inference

`PathParams` parses `:param` segments; `MergedParams` merges explicit schemas;
`SectionedInputSchema` splits body/query/params/headers/cookie; `ContractInputOf` /
`ContractOutputOf` infer from Standard Schema (`http/src/controller/define-contract.ts:106-170`).

### Standard Schema

`~standard` types are the validation interface (`core/src/standard-schema.ts`),
keeping Valibot/Zod interchangeable.

### Eden Treaty type bridge

The client's `TypedClient` derives controller/method keys from a `RouteRecord` map
(`client/src/route-types.ts:19-84`), augmented by generated route-tree code.

## 3. Weaknesses (Verified)

1. **`any` in public-ish paths.**
   - `AnyQb = any` is the grammar's dynamic-SQL boundary (`data/src/query/grammars/pg.ts:20`).
   - Method tables for clauses/actions use `any` (`data/src/query/clauses/*`).
   - `validateOutput` accepts non-Standard schemas via `safeParse` casts
     (`http/src/pipeline/after-handle.ts:19-48`).
2. **Manually restated types drift.** `ModelCore` restates `QueryBuilder`'s surface
   (`data/src/model/types.ts:227-330`).
3. **Invariant model generics.** `Model` is invariant in field generics, so the registry
   stores `object` and `searchAcross` accepts a structural `Model`
   (`data/src/model/register.ts:8-11`).
4. **Opaque unit seams are `object`.** `defineApp`'s unit arrays cannot distinguish a
   controller from a model (`core/src/app/define-app.ts:18-44`).
5. **Engine-derived types in public positions** (auth, workflows, jobs-pg-boss).
6. **Type-level tests are sparse.** `data` has two type suites under `src/tests/types`;
   `ui` has type tests; there is no repo gate enforcing inference contracts
   (the functionality gate checks barrel symbol snapshots, not type shapes).
7. **No measured type-check budget.** `tsc` time per package is not tracked, so
   inference regressions are invisible.
8. **Duplicated public types** across packages (`Session`/`User` in core and auth,
   `PGliteLike` in workflows and jobs-pg-boss).

## 4. Assessment

The type system is the framework's strongest asset at the model and contract layers
(end-to-end inference without codegen is real), and its weakest at the boundaries
(`any` escapes, restated surfaces, untyped seams). The greenfield strategy is in
`04-public-api/typescript-inference.md`: keep the inference, cap the recursion,
test both positive and negative cases, and measure compiler cost.
