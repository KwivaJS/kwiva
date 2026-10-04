# Kwiva Engineering Coding Standard

This standard is derived from what the codebase's own best packages already
do — `@kwiva/core`, `@kwiva/config`, and `@kwiva/client` in particular —
not invented from first principles. Where a rule has a violation elsewhere
in the tree, the violation is cited so the standard reads as "this is
already how the good code works" rather than "this is a wishlist." Every
rule uses the vocabulary from the `codebase-design` skill (module,
interface, seam, adapter, depth) and the `code-review` skill's Fowler
smell baseline where relevant, so review conversations have a shared
vocabulary instead of ad hoc language per reviewer.

## 1. Every package's `dependencies` field is a contract, not a convenience

**Rule:** if `src/` (excluding `*.test.ts`) does not import a package, it is
not a `dependency`. If only `*.test.ts` imports it, it is a `devDependency`.

**Why:** a stale dependency is silent debt — it inflates install size, hides
the package's real coupling from anyone reading `package.json` as a
map of the architecture, and (per F-CON-01) has already happened six times
in this codebase without being caught, because nothing checks for it.

**Verification:** `test/functionality/graph.test.ts` should gain the
unused-dependency check described in F-PKG-01 (Roadmap Phase 1, Testing
& Verification Strategy §"Dependency-graph completeness"). Until that
lands, this is a manual review-checklist item.

**Reference implementation:** `@kwiva/client`'s `package.json` — runtime
`dependencies` list only what `src/index.ts` and `src/client.ts` actually
import; `@kwiva/data` and `@kwiva/http` sit under `devDependencies` because
only `client.test.ts` touches them.

## 2. The structural-seam pattern: prefer a local structural type over a
   package dependency when only shape, not behavior, is needed

**Rule:** if a module only needs to know that "some object has this shape"
(e.g. "a function that takes a Request and returns a Response-like thing"),
declare that shape as a local `interface`/`type` instead of importing the
package that happens to define the canonical version of that shape. Reserve
a real dependency for when the module needs the package's actual runtime
behavior (a function to call, a class to instantiate), not just its type.

**Why:** every unnecessary dependency edge is a wider seam than the module
needs — per `codebase-design`, "one adapter means a hypothetical seam";
don't pay for the coupling until something actually varies across it. A
package that only ever receives one shape of object doesn't need the
producer's own type — a structural type at the point of use is enough, and
it's also strictly easier to unit test (construct a plain object matching
the shape, no need to import or mock the real package).

**Reference implementation:** `@kwiva/client/src/types.ts` (avoids
`@kwiva/http`); the *intent* (not yet the manifest) in
`@kwiva/react/src/query.ts:10` (avoids `@kwiva/client`).

**Violation to fix (Roadmap Phase 1):** `@kwiva/react`'s `package.json`
lists `@kwiva/client` under `dependencies` despite `query.ts` applying this
exact pattern to avoid needing it — move it to `devDependencies` (it's only
used by `react`'s own test suite) to match the pattern it already follows
in code.

## 3. Engines are never re-exported un-wrapped; hide them behind a Kwiva
   type at every public boundary

**Rule:** every function or value exported from a package's `index.ts`
(its public entry point) must have an explicit, Kwiva-owned return type —
never an inferred type that structurally resolves to a type declared inside
an "engine" package (per ADR-0016's Engines list: `nitropack`/`h3`,
`drizzle-orm`, `bun:sqlite`, `better-auth`, `@tanstack/query`,
`@tanstack/react-router`/`@tanstack/router-core` — the last two per
`docs/kwiva-review-plan/02-routing-architecture-discrepancy.md`'s
recommended ADR-0024 reclassification), and never a bare re-export of an
engine's own function.

**Why:** this is the entire point of ADR-0016 — engines can be swapped
later (the ADR's stated reason for hiding them) only if nothing outside
their one owning package ever names their types directly. An un-annotated
`export function foo(x)` that happens to call an engine internally is a
silent leak: TypeScript infers the real engine type, ships it in the
package's `.d.ts`, and every downstream consumer is now coupled to the
engine whether or not they meant to be.

**Enforcement checklist for every new exported function:**
1. Does this function's return type include an explicit annotation?
2. If not, run `tsc --declaration` (or check the emitted `.d.ts`) and
   confirm the inferred type does not name anything from an `ENGINE_OWNERS`
   package (`test/functionality/no-engine-imports.test.ts`).
3. If it does, either stop exporting the function from `index.ts` (keep it
   internal to the `*-adapter.ts`/engine-touching file, per rule 4 below),
   or wrap the return value in a Kwiva-owned type.

**Violations to fix (Roadmap Phase 1):** `@kwiva/data`'s `buildTable()`
(F-PKG-06); `@kwiva/react`'s router re-exports and likely `QueryClient`
surface; `@kwiva/ui`'s `defineTheme()`.

## 4. Every engine touchpoint lives in exactly one file per package, named
   `*-adapter.ts`, and that file is the only place the engine's own types
   are allowed to appear unwrapped

**Rule:** if a package wraps an engine, all of that engine's imports funnel
through one clearly-named file (e.g. `drizzle-adapter.ts` for
`@kwiva/data`). Code in every other file in the package interacts with the
engine only through that adapter's exported, Kwiva-typed surface.

**Why:** this gives engine-hiding (rule 3) a concrete home instead of being
a diffuse aspiration. It also makes an engine swap (the reason ADR-0016
exists) a one-file change in the ideal case, and makes rule 3's checklist
trivial to apply — you only need to inspect exports from `*-adapter.ts`
files for leaks, not the whole package.

**Reference implementation:** `@kwiva/data/src/drizzle-adapter.ts` already
follows this shape structurally (all Drizzle imports are confined to this
one file) — its only defect is that one of its exports breaks rule 3
(F-PKG-06), not that the adapter-file pattern itself is wrong.

## 5. `defineX` is for app-facing constructs; `makeX` is for internal
   builder APIs a `defineX` callback consumes

**Rule:** name a factory `defineX` only if application code calls it
directly to declare a framework construct (a model, a controller, a page).
Name it `makeX` if it produces a builder object that gets *passed into* a
`defineX` callback, and never call it from application code directly.
`configureX` names a passthrough over a plain configuration value (see rule
6). Never use `defineX` for a passthrough.

**Reference implementation:** `@kwiva/schema`'s `makeFieldApi`/
`makeRelationApi`/`makeValidationChain` build the `f`/`r` objects handed
into a `defineModel(...)` callback; app code never calls `makeFieldApi`
itself. This distinction is currently correct in code but undocumented in
ADR-0019 — see `01-defineX-convention-audit.md`, F-DX-07, for the exact
sentence to add.

**Violation to fix (Roadmap Phase 1):** `@kwiva/ui`'s `defineTheme` is a
config passthrough wearing `defineX` naming — rename to `configureTheme`
per rule 6, or give it real construct-like depth (validate/merge, return a
`KwivaTheme` type per rule 3) and keep the name.

## 6. No factory for pure configuration

**Rule (already stated in ADR-0019, generalized here):** if a function's
entire job is to accept a value and return the same shape of value
unchanged or lightly merged, it is configuration, not a construct. Name it
`configureX`, not `defineX`.

## 7. Every cross-package contract that other packages compile against gets
   an explicit, versioned freeze marker once it stabilizes

**Rule:** once a type is consumed by two or more other packages (not just
used internally), add an explicit comment stating the type is frozen for
additive changes only, and, if the type is complex enough that a single-
field addition needs to be distinguishable at runtime (not just at the
type level), give it a version constant the way `@kwiva/schema`'s
`ModelIR` has `IR_VERSION`.

**Why:** `@kwiva/schema`'s `ModelIR` is exactly this kind of contract
(consumed by `data`, `http`, `react`) and is the only type in the codebase
that documents its own stability guarantee this explicitly. Other equally
cross-cutting types — `@kwiva/http`'s `Controller`/`Middleware` interfaces,
`@kwiva/data`'s `Row`/`ModelHandle` shapes — carry the same blast radius if
broken but have no equivalent marker today.

**Action (Roadmap Phase 4):** identify every type consumed by 2+ packages
(a mechanical `grep` across `packages/*/src/` for cross-package type
imports gives the candidate list) and add the freeze-comment convention to
each; add `IR_VERSION`-style constants only where the type is complex
enough to need one (not every frozen type needs a version number — `Row`
likely doesn't; a wire-format like the IR does).

## 8. A `defineX` construct is not "done" until its `make:*` generator
   produces a file that calls it

**Rule (ADR-0019's own "definition of done," generalized into a checklist):**
when a new `defineX` factory ships:
1. It has a `make:<name>` CLI generator.
2. The generator's template output actually calls `defineX(...)` — not a
   bare function/object, unless the construct is a generated-data-only
   artifact with no runtime factory by design (e.g. SQL migrations, per
   F-DX-05).
3. A repo-level functionality test (see `01-defineX-convention-audit.md`,
   F-DX-07, and the Testing & Verification Strategy's proposed
   `definex-parity.test.ts`) asserts both (1) and (2) hold.

**Current exceptions, tracked not silent (per rule 8's own spirit):**
`make:policy`, `make:job`, `make:task`, `make:event`, `make:service`
currently scaffold plain functions because their backing `defineX`
factories don't exist yet (F-DX-03, F-DX-02). Each such generator carries a
`// TEMPORARY (Mn): ...` comment (per `03-package-by-package-review.md`'s
`@kwiva/cli` section) until its factory ships, at which point the generator
is updated and the comment removed in the same batch.

## 9. File organization scales with responsibility breadth, decided once,
   revisited before the next major consumer arrives

**Rule:** a package with a narrow, single responsibility (config loading,
logging, the field DSL) stays flat — one file per concern, no
subdirectories, following `@kwiva/core`/`@kwiva/config`/`@kwiva/schema`. A
package with a genuinely broad responsibility (an HTTP kernel with
controllers, middleware, three adapters) subdivides into subdirectories by
concern, following `@kwiva/http`'s `controller/`/`middleware/`/`adapter/`
split. When a package's responsibility is about to broaden because a new
consumer is about to start depending on it heavily, restructure *before*
that consumer lands, not after — restructuring underneath a live dependent
is strictly riskier.

**Violation to fix ahead of schedule (Roadmap Phase 5):** `@kwiva/ui` is
still flat (2 files) despite already anticipating growth in its own header
comment, and `@kwiva/studio` (currently a stub) will become its heaviest
consumer. Split before Studio scaffolding begins.

## 10. Every package declares which construct's ADR governs it, in its own
    `index.ts` header comment

**Observation, not yet a rule — proposed for adoption:** the packages that
do this already (`@kwiva/data`'s `drizzle-adapter.ts`: *"ADR-0016 — engine
hidden"*; `@kwiva/react`'s `router.ts`: names the hybrid pattern outright)
are exactly the packages where a reviewer doesn't have to go hunting
through `docs/framework/adr/` to understand *why* a file is shaped the way
it is. Packages that don't do this (most of them) are harder to review cold.
Proposed as a lightweight addition to the standard, not a blocking rule:
every package's `index.ts` should open with a one-line comment naming the
ADR(s) that govern its shape, the way `@kwiva/schema`'s `ir.ts` names the
freeze contract and `@kwiva/router`'s `index.ts` names the owned-core
pattern.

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
