# 08 — TypeScript type system assessment

**Spec baseline:** [`tsconfig.json`](../../tsconfig.json),
[`docs/engineering-coding-standard.md` rules 3 and 7](../../docs/engineering-coding-standard.md)

## Configuration

`strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, ESNext modules,
`moduleResolution: bundler`, `customConditions: ["bun"]`, `types: ["bun"]`,
no emit at root (`tsconfig.json:2-19`). This is a strong baseline.

## What is done well

- **Frozen cross-cutting contracts.** Model IR is additive-only with
  `IR_VERSION`; `Session`/`User` carry explicit freeze comments
  (`core/src/context/context.ts:58-80`); coding standard rule 7 asks for freeze
  markers on any type consumed by 2+ packages.
- **Inference from factories.** `defineModel` infers row/input types from the
  field DSL through `SystemFields<F,O>` / `ScopeMapOf<F,O>`
  (`define-model.ts:40-46`); `defineService` infers service API via
  `ServiceFactory<infer T>` and `ServicesOf<F>` (`define-service.ts:15-25`);
  `defineMcpTool` and contracts follow the same pattern.
- **Engine types are wrapped at public boundaries.** `dialect/kysely.ts:116-131`
  re-exports Kysely types only internally; rule 3's declaration-leak check is
  enforced by the engine-seal gate.
- **Additive context extension.** `RequestContextWith<T>` lets http/auth/data
  extend `RequestContext` without renaming core fields
  (`core/src/context/context.ts:52-56`).
- **End-to-end client types** via Eden + generated route tree
  (`client/`, `cli/codegen/route-tree.ts`).

## Weak points with evidence

| Weak point                             | Evidence                                                                                                                                            | Consequence                                                                                       |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Empty unit interfaces                  | `define-app.ts:18-35` — `ModelUnit {}`, `ServiceDefinition {}`, `ControllerDefinition {}`                                                           | `defineApp` accepts arbitrary values; IDE cannot tell what a unit is                              |
| `query` type inconsistency             | `HttpContext.query: Record<string,string>` (`pipeline/context.ts:32-60`) vs `HttpInput.query: Record<string,unknown>` (`:24-30`) and cast at `:283` | Users get a narrower type than runtime guarantees; multi-value query params silently mistyped     |
| Ambient service lookup                 | `loadService` relies on ALS or explicit context; `lookup` returns `undefined` on missing name (`define-service.ts:88-98`)                           | Type says `ServiceApi<F>` but runtime can throw; explicitness is good, but the API shape hides it |
| Module-level ambient DB                | `dialect/kysely.ts:83-114`                                                                                                                          | Not a type issue, but defeats per-app typed DB injection                                          |
| Browser/server seam by convention only | ADR decision 12.12: root `@kwivajs/core` barrel is server-only; browser code must import `@kwivajs/core/guards` / `/html`                           | A mis-import compiles and breaks at runtime/bundle time; no gate enforces it                      |
| Introspection degrades to `unknown`    | `cli/codegen/introspect/` duck-typed Standard Schema; unknown shapes → `unknown`                                                                    | Acceptable degradation, but silent — users may not notice generated types are weak                |
| Generated route ids                    | verb+counter unless `name` supplied (`define-controller.ts:318-326`)                                                                                | Duplicate-id runtime error is easy to hit when writing many GET routes                            |

## Type-safety recommendations

1. **P1 — Give unit seams structural shape.** Replace empty interfaces with the
   minimal discriminated shape each package actually consumes (e.g.
   `ControllerDefinition { prefix: string; routes: RouteDefinition[] }`) while
   keeping the core dependency-free via structural typing (coding standard
   rule 2). R-09.
2. **P1 — Align `query` types.** Decide whether Kwiva supports multi-value query
   params; type `query` accordingly (`Record<string, string | string[]>`) or
   document single-value normalization and keep `Record<string,string>` end to
   end. Remove the `as Record<string,string>` cast. R-09.
3. **P1 — Add a browser-import gate.** Extend the functionality suite to reject
   imports of `@kwivajs/core` root from browser-reachable packages. R-05.
4. **P2 — Emit an API reference from the barrel snapshot.** 30 entry points,
   23 factories — generated docs would remove the "where is this defined?"
   problem without duplicating prose.
5. **P2 — Type-level tests for the contract surface.** Existing `*.type.test.ts`
   files exist; extend them to cover `defineApp` unit shapes and route params.

## Non-recommendations

- Do **not** add `ts-morph`/transpiler-based DI metadata; reflection is
  explicitly out of scope unless a compelling technical justification appears.
- Do **not** weaken `noUncheckedIndexedAccess` to silence the many
  `Record<string, unknown>` casts. The casts are the smell, not the flag.

Cross-references: [07-public-api-audit.md](07-public-api-audit.md),
[12-dependency-injection.md](12-dependency-injection.md).
