# Kwiva Engineering Coding Standard

This standard is derived from what the framework's own best packages already
do — not invented from first principles. Where a rule names an engine, the
engine list is ADR-0001–0004, ADR-0010–0012 (Elysia, Eden, TanStack Query,
Kysely, PGLite,
Bun.SQL, evlog plus any
added later); the vocabulary of module/interface/seam/adapter comes from the
`codebase-design` skill, so review conversations share a vocabulary instead
of ad hoc language per reviewer.

## 1. Every package's `dependencies` field is a contract, not a convenience

**Rule:** if `src/` (excluding `*.test.ts`) does not import a package, it is
not a `dependency`. If only `*.test.ts` imports it, it is a `devDependency`.

**Why:** a stale dependency is silent debt — it inflates install size and
hides the package's real coupling from anyone reading `package.json` as a
map of the architecture. The `@kwiva/*` dependency graph is strictly acyclic
(ADR-0009), so a stale entry also obscures the edges the graph gate actually
enforces.

**Verification:** the repo's graph gate
(`test/functionality/graph.test.ts`) enforces both directions: the acyclic
`@kwiva/*` graph, and that every declared runtime `dependency` is imported by
non-test `src/` (a declared-but-unused dependency fails the gate). External
engines that are reserved-but-unused by design are recorded in the gate's
`KNOWN_UNUSED` set, which may only shrink.

## 2. The structural-seam pattern: prefer a local structural type over a

package dependency when only shape, not behavior, is needed

**Rule:** if a module only needs to know that "some object has this shape",
declare that shape as a local `interface`/`type` instead of importing the
package that happens to define the canonical version. Reserve a real
dependency for when the module needs the package's actual runtime behavior,
not just its type.

**Why:** every unnecessary dependency edge is a wider seam than the module
needs — "one adapter means a hypothetical seam." A structural type at the
point of use is also strictly easier to unit test (construct a plain object
matching the shape, no need to import or mock the real package).

## 3. Engines are never re-exported unwrapped; hide them behind a Kwiva type

at every public boundary

**Rule:** every function or value exported from a package's `index.ts`
public entry must have an explicit, Kwiva-owned return type — never an
inferred type that structurally resolves to a type declared inside an engine
package (per ADR-0001–0004, ADR-0010–0012), and never a bare re-export of an engine's own
function.

**Why:** engines can be swapped later only if nothing outside their one
owning package ever names their types directly. An un-annotated
`export function foo(x)` that happens to call an engine internally is a
silent leak: TypeScript infers the real engine type, ships it in the
package's `.d.ts`, and every downstream consumer is now coupled to the engine
whether or not they meant to be.

**Enforcement checklist for every new exported function:**

1. Does this function's return type include an explicit annotation?
2. If not, run `tsc --declaration` (or check the emitted `.d.ts`) and confirm
   the inferred type does not name anything from an engine package.
3. If it does, either stop exporting the function from `index.ts` (keep it
   internal to the `*-adapter.ts` file, per rule 4), or wrap the return
   value in a Kwiva-owned type.

Enforced by the engine-seal gate
(`test/functionality/engine-imports.test.ts`), which asserts app code imports
only `@kwiva/*`.

## 4. Every engine is sealed in exactly one file per package — named

`*-adapter.ts` or an equally clear engine name such as `dialect/*` — and
that file is the only place the engine's own types are allowed to appear
unwrapped

**Rule:** if a package wraps an engine, all of that engine's imports funnel
through one clearly-named file (e.g. `dialect/kysely.ts`, `dialect/pglite.ts`,
and `dialect/bun-sql.ts` — one per engine — for `@kwiva/data`, or
`elysia-adapter.ts` for `@kwiva/http`). Code in every other file in the package
interacts with the engine only through that adapter's exported, Kwiva-typed
surface.

**Why:** this gives engine-hiding (rule 3) a concrete home instead of a
diffuse aspiration. It makes an engine swap a one-file change in the ideal
case, and it makes rule 3's checklist trivial to apply — you only need to
inspect exports from adapter/dialect files for leaks, not the whole package.

## 5. `defineX` is for app-facing constructs; `makeX` is for internal

builder APIs a `defineX` callback consumes

**Rule:** name a factory `defineX` only if application code calls it
directly to declare a framework construct (a model, a controller, a page).
Name it `makeX` if it produces a builder object that gets _passed into_ a
`defineX` callback, and never call it from application code directly.
`configureX` names a passthrough over a plain configuration value (see rule
6). Never use `defineX` for a passthrough.

**Reference implementation:** the app-facing interface is `defineX` +
`make:` generator (ADR-0009) — every new public construct ships both.

## 6. No factory for pure configuration

**Rule:** if a function's entire job is to accept a value and return the
same shape of value unchanged or lightly merged, it is configuration, not a
construct. Name it `configureX`, not `defineX`.

Provider adapters are the same case: engine wrappers such as
`auth-better-auth`, `mail-resend`, `mail-smtp`, `store-redis`, and
`jobs-pg-boss` are selected by `src/config/*.ts` sections. Their builders are
internal `createX` functions or installers, never public `defineX` factories,
and config stores env var names rather than credentials.

## 7. Every cross-package contract that other packages compile against gets

an explicit, versioned freeze marker once it stabilizes

**Rule:** once a type is consumed by two or more other packages (not just
used internally), add an explicit comment stating the type is frozen for
additive changes only, and — if the type is complex enough that a
single-field addition must be distinguishable at runtime, not just at the
type level — give it a version constant the way the model IR carries
`IR_VERSION`.

**Why:** the model IR is exactly this kind of contract (consumed by the data
and server layers) and is the canonical frozen additive-only contract
(ADR-0009). Other equally cross-cutting types carry the same blast radius if
broken but deserve the same explicit marker.

**Action:** identify every type consumed by 2+ packages (a mechanical grep
across `packages/*/src/` for cross-package type imports gives the candidate
list) and add the freeze-comment convention to each. `IR_VERSION`-style
constants belong only where a type is complex enough to need one — not every
frozen type needs a version number.

## 8. A `defineX` construct is not "done" until its `make:*` generator

produces a file that calls it

**Rule (ADR-0009's own definition of done, generalized into a checklist):**
when a new `defineX` factory ships:

1. It has a `make:<name>` CLI generator.
2. The generator's template output actually calls `defineX(...)` — not a
   bare function/object, unless the construct is a generated-data-only
   artifact with no runtime factory by design (e.g. SQL migrations).
3. A repo-level functionality test asserts both (1) and (2) hold.

Any generator that scaffolds a plain function because its backing factory
does not exist yet carries a `// TEMPORARY (Mn): ...` comment until that
factory ships, at which point the generator is updated and the comment
removed in the same batch.

## 9. File organization scales with responsibility breadth, decided once,

revisited before the next major consumer arrives

**Rule:** a package with a narrow, single responsibility stays flat — one
file per concern, no subdirectories. A package with a genuinely broad
responsibility (an HTTP kernel with controllers, middleware, adapters)
subdivides into subdirectories by concern. When a package's responsibility
is about to broaden because a new consumer is about to start depending on it
heavily, restructure _before_ that consumer lands, not after — restructuring
underneath a live dependent is strictly riskier.

## 10. Every package declares which ADR's engine it wraps, in its own

    `index.ts` header comment

Every package's entry file should open with a one-line comment naming the
ADR(s) and engine that govern its shape, the way a `*-adapter.ts` file names
its hidden engine. This makes review possible without hunting through
`docs/framework/adr/` to understand why a file is shaped the way it is.

## 11. Package source layout: domain subfolders, index re-exports, test placement

**Rule:** `packages/<pkg>/src/` subdivides by domain into single-word
kebab-case folders. Each domain folder holds its implementation files, unit
tests co-located as `<feature>.test.ts`, and an `index.ts` that re-exports the
domain's public surface. The package root `index.ts` re-exports every domain.
Integration fixtures, integration tests, type tests, and snapshots live under
`src/tests/`:

```
packages/<pkg>/src/
├── <domain>/
│   ├── <feature>.ts
│   ├── <feature>.test.ts
│   └── index.ts
├── index.ts
└── tests/
    ├── fixtures/<domain>/
    ├── integration/*.integration.test.ts
    ├── types/*.type.test.ts
    └── __snapshots__/
```

Core and its `config` domain shipped flat while their responsibility stayed
narrow (Rule 9); R1 organized them into domain subfolders when the
responsibility broadened. The convention applies to every package
implemented from M2 onward.

**Decomposition budget (R1.7):** a non-test source file is at most ~400 lines,
and a non-test function/method is at most ~80 lines. Both are ratcheted by
`test/functionality/size-budget.test.ts` (a `size-budget.baseline.json` for
files and a `function-budget.baseline.json` for functions); recorded oversize
entries may only shrink.

**Why:** one construct maps to one home at every depth — the file browser
shows the domain model without opening files, and the package `index.ts`
reads as the public-surface inventory the engine seal and graph gate reason
about.

## Summary checklist (for PR review)

- [ ] Does every new/changed `dependencies` entry correspond to a real
      `src/` (non-test) import? (Rule 1)
- [ ] Could this new dependency be replaced by a structural type instead?
      (Rule 2)
- [ ] Does every new export from `index.ts` have an explicit return type
      that names no engine package's type? (Rule 3)
- [ ] Are all of this package's engine touchpoints confined to one
      `*-adapter.ts` file? (Rule 4)
- [ ] Is the new factory named `defineX` (app-facing construct), `makeX`
      (internal builder), or `configureX` (config passthrough) — correctly?
      (Rules 5–6)
- [ ] If this type is now consumed by 2+ packages, does it carry a freeze
      marker? (Rule 7)
- [ ] Does this new `defineX` ship with a working `make:*` generator that
      calls it? (Rule 8)
- [ ] Does this package's file structure still match its responsibility
      breadth? (Rule 9)
- [ ] Does this package's entry file name the ADR/engine that governs it?
      (Rule 10)
- [ ] Does new code live in a domain subfolder with co-located unit tests
      and an `index.ts` re-export; do integration fixtures, type tests, and
      snapshots live under `src/tests/`? (Rule 11)
