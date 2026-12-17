# TypeScript inference strategy

> How Kwiva gets strong inference without unmaintainable or slow types.

## 1. Principle

Types are a product surface with a budget. Every public generic must earn its
compiler cost with a user-visible inference benefit, and must be tested both
positively and negatively.

## 2. Where inference matters (ranked)

| #   | Flow              | From → To                                                       | Budget |
| --- | ----------------- | --------------------------------------------------------------- | ------ |
| 1   | Route contract    | path + input schema → `ctx.params`, `ctx.input`, handler return | strict |
| 2   | Client            | route manifest → `client.posts.get()` args/result               | strict |
| 3   | Model             | field DSL → row/input/relations                                 | strict |
| 4   | Context extension | middleware/deps → `ctx.session`, `ctx.user`                     | strict |
| 5   | Providers         | token graph → injected values                                   | strict |
| 6   | Modules           | exports → resolvable providers                                  | medium |
| 7   | Plugins           | contributions → app surface                                     | medium |
| 8   | Config            | schema → `config()`                                             | medium |

## 3. Techniques to keep

- Generic accumulation on a small number of parameters (route schema, model fields).
- Mapped types over field records (`RowOf`, `InputOf`) with a single level of key remapping.
- Branded phantom fields for DSL metadata (already effective).
- Declaration merging for app-augmentable registries (`ClientRegister`, `ModelRegistry`).
- `const` type parameters where literal preservation matters.
- Tuple inference for middleware chains.

## 4. Techniques to bound

- No recursive path parsing beyond a fixed depth; a depth-limited parser with a documented fallback string type.
- No conditional-type chains longer than ~3 levels in public positions.
- No type-level execution of the whole route table; per-route types only.
- No inference through `any` escape hatches: internal `any` is allowed only in a grammar boundary with a named type.
- Version the public generics: `TypedClient<V1>` so internals can change.

## 5. The route → client flow

```
defineController
  → RouteDefinition<Method, Path, Input, Output>
  → manifest entry
  → generated RouteRecord augmentation (CLI)
  → ClientRegister[Controller.method]
  → TypedClient controller/method/args/result
```

Each arrow is a named type, testable in isolation. The generated file is the only
codegen in the chain; everything else is inference.

## 6. Model inference

```ts
const Post = defineModel((f) => ({
  id: f.id(),
  title: f.string(),
  author: f.belongsTo(() => User),
}));
type Row = RowOf<typeof Post.fields>; // { id: string; title: string; authorId: string }
type Input = InputOf<typeof Post.fields>; // { id?: string; title: string; authorId?: string }
```

Rules: `RowOf` adds FK aliases; `InputOf` handles optional/default; relation names are a separate mapped type. No intersection of more than three mapped types in one public alias.

## 7. Type tests

Every public inference contract gets:

```ts
// positive
type _ = Expect<
  Equal<RowOf<PostFields>, { id: string; title: string; authorId: number }>
>;
// negative
// @ts-expect-error missing required field
const bad: InputOf<PostFields> = { title: "x" };
```

Run with `tsc --noEmit` on `*.type-test.ts` files and `@ts-expect-error` markers
so a regression fails CI.

## 8. Compiler performance

Measured in CI:

- `tsc --noEmit` wall time for a reference app (100 routes, 20 models, 5 modules).
- Instantiation count via `tsc --extendedDiagnostics` (`Instantiations` budget).
- Type depth budget: fail if the reference app exceeds 2× the baseline.

This is the "excellent autocomplete but slow tsc is not excellent DX" principle
made enforceable.

## 9. Declaration generation

- Every package emits `.d.ts` via tsc (`tsconfig.package.json`).
- Public declarations must not reference internal engine types; the build fails when a third-party type appears in a public signature (API extractor/review gate).
- No `any` in emitted public declarations (checked by a declaration lint).

## 10. Anti-patterns rejected

- `as any` in public signatures.
- Restating a surface manually (`ModelCore` vs `QueryBuilder` drift).
- Invariant generics that force structural erasure at registries.
- Opaque `object` unit seams.
- Engine-derived public aliases.
- Unbounded recursive route types.
