# Cross-Package Consistency Matrix

This matrix checks the same handful of conventions across every implemented
package, side by side, so inconsistencies are visible in one place instead
of buried in 12 separate reviews. Rows are conventions; cells cite the
actual file. "✅" means the package follows the convention observed as
majority practice; "⚠️" flags a deviation worth fixing; "—" means not
applicable to that package's shape.

## 1. Dependency-declaration accuracy

| Package | Declared deps all used? | Notes |
|---|---|---|
| `core` | ✅ | — |
| `schema` | ✅ | — |
| `config` | ✅ | `@kwiva/core` import for `RouteRulesMap` confirmed real |
| `data` | ✅ | — |
| `http` | ✅ | — |
| `auth` | ⚠️ | `@kwiva/core` unused (F-PKG-01) |
| `client` | ✅ | model exemplar — test-only deps correctly under `devDependencies` |
| `react` | ⚠️⚠️ | `@kwiva/core`, `@kwiva/client` both unused (F-PKG-01) |
| `router` | ✅ | — |
| `ui` | ⚠️ | `@kwiva/data` unused (F-PKG-01) |
| `cli` | ✅ | depends on nearly everything by design; all confirmed used by generators |
| `testing` | ⚠️⚠️ | `@kwiva/core`, `@kwiva/config` both unused (F-PKG-01) |

**Verdict:** 5 of 12 implemented packages have at least one stale declared
dependency. This is the single most common, most mechanically fixable
inconsistency in the codebase — see Refactoring Roadmap Phase 1.

## 2. The structural-seam pattern (avoiding a dependency edge via a local type)

| Package | Uses the pattern? | Declares the avoided package correctly? |
|---|---|---|
| `client` (avoids `@kwiva/http`) | ✅ `types.ts` | ✅ `@kwiva/http` only in `devDependencies` |
| `react` (avoids `@kwiva/client`) | ✅ `query.ts:10` comment confirms intent | ⚠️ `@kwiva/client` still in `dependencies`, not `devDependencies` — same pattern, inconsistent manifest treatment |

**Verdict:** the pattern itself is correct and should be named in the
coding standard (see 05, §"The structural-seam pattern"). `@kwiva/react` is
the one place it's applied but not carried through to the manifest — a
one-line fix, not a design problem.

## 3. Engine-hiding (ADR-0016): does the package's public API ever leak a
third-party engine type through an un-annotated return type or re-export?

| Package | Engine(s) owned | Leak found? |
|---|---|---|
| `core` | `@logtape/*` | No — logger surface returns Kwiva-defined types only |
| `data` | `drizzle-orm`, `bun:sqlite` | **Yes** — `buildTable()` (F-PKG-06, High) |
| `http` | `nitropack`/`h3` | Unverified — flagged for a dedicated pass (Roadmap Phase 4), adapters not yet audited |
| `auth` | `better-auth`, `@better-auth/*` | Not found in the surface reviewed; `defineAuth`'s return type wraps rather than re-exports the engine's own handler type |
| `react` | `@tanstack/react-query`, `@tanstack/react-router` | **Yes, both** — router (file 02) confirmed; query surface likely (see `03-package-by-package-review.md`, `@kwiva/react` section) |
| `ui` | `@mantine/*`, TanStack Table v9 | **Yes** — `defineTheme` returns `MantineThemeOverride` directly (F-DX-06) |
| `cli` | `@clack/*` | Not found — `prompt.ts` wraps Clack behind Kwiva-named functions |

**Verdict:** engine-hiding is the least consistently applied ADR-0016 rule
in the codebase. 3 of 7 engine-owning packages have a confirmed or
likely leak; 1 more (`http`) hasn't been fully audited. This should become
a **named, repeatable check** (Roadmap Phase 4 proposes a lint rule:
flag any exported function whose inferred return type resolves to a type
declared in a package listed in `no-engine-imports.test.ts`'s
`ENGINE_OWNERS`, unless the function is itself in that package's own
`*-adapter.ts` file and not re-exported from `index.ts`).

## 4. `defineX` factory shape

| Package | Factories | Consistent signature shape (`options → instance`, no side effects at call time)? |
|---|---|---|
| `config` | `defineConfig` (×3 overloads) | ✅ |
| `data` | `defineModel`, `defineSeeder` | ✅ |
| `http` | `defineController`, `defineMiddleware`, `defineWebSocket`, `defineMacro`, `defineApp` | ✅ (`defineApp` is the one factory that *does* have a boot-time side effect by necessity — composing the Nitro app — documented as such in its own header) |
| `auth` | `defineAuth`, `defineTenancy` | ✅ |
| `react` | `definePage` | ✅ |
| `testing` | `defineFactory` | ✅ (placement question is separate, see F-DX-04) |
| `cli` | `defineCommand` | ✅ |
| `ui` | `defineTheme` | ⚠️ identity passthrough, not a real construct (F-DX-06) |

**Verdict:** the `defineX` *signature shape* is consistently applied
everywhere it's used — one clean win worth stating explicitly rather than
only cataloguing problems. `defineTheme` is a naming/scope issue, not a
signature-shape issue.

## 5. Error handling

| Package | Has a dedicated error module? | Shape |
|---|---|---|
| `data` | ✅ `errors.ts` | Kwiva-specific error classes (evidence: file exists, dedicated to this concern) |
| `http` | Distributed across controller/middleware files (`ErrorHook`, `StopHook` types in `types.ts`) | Hook-based, not a thrown-class model |
| `router` | Signal-based (`RedirectSignal`, `NotFoundSignal` — thrown-and-caught control-flow signals, not user-facing errors) | Distinct pattern by design (control flow, not error reporting) |
| `config` | Unverified — not confirmed whether env-validation failures use `@kwiva/data`-style error classes or a different shape | **Unverified**, needs one direct check (Roadmap Phase 4) |
| `auth`, `client`, `cli`, `ui` | Not confirmed from files read | **Unverified** |

**Verdict:** this dimension could not be fully verified within this review
pass — flagged honestly rather than asserting consistency or inconsistency
that wasn't directly confirmed. Roadmap Phase 4 includes a dedicated
"error-shape audit" task: read every package's error-producing code path
and confirm whether `@kwiva/data`'s `errors.ts` pattern (dedicated classes)
is in fact the majority convention worth standardizing on, or whether
`@kwiva/http`'s hook-based model is intentionally different because HTTP
errors need to become responses, not just be thrown. These may legitimately
be two different, both-correct patterns for two different problems (data
errors vs. HTTP response errors) — the audit's job is to confirm that's the
real shape of the distinction and document it, not to force one shape onto
both.

## 6. File organization (files-per-package vs. responsibility breadth)

| Package | Files | Subdirectories | Breadth vs. structure fit |
|---|---:|---:|---|
| `core` | 6 | 0 | ✅ flat, matches narrow responsibility |
| `config` | 7 | 0 | ✅ flat, matches narrow responsibility |
| `schema` | 5 | 0 | ✅ flat, matches narrow responsibility |
| `data` | 21 | 0 (flat, by filename convention: `collection.ts`, `query-builder.ts`, `query-conditions.ts`, ...) | ✅ broad responsibility, flat-but-well-named files |
| `http` | 34 | 7 (`controller/`, `middleware/`, `adapter/`, ...) | ✅ broadest responsibility, correctly subdivided |
| `cli` | 13 | 1 (`commands/`) | ✅ |
| `router` | 8 | 0 | ✅ |
| `react` | 9 | 0 | ✅ |
| `ui` | 2 | 0 | ⚠️ **flat despite growing responsibility** — see `03-package-by-package-review.md`'s `@kwiva/ui` section, point 3 |

**Verdict:** file organization scales sensibly with responsibility
everywhere except `@kwiva/ui`, which is the one package whose structure
should be revisited *before*, not after, its next consumer (`@kwiva/studio`)
starts depending on it.

## 7. Test-to-source ratio

| Package | Test files / Source files | Ratio |
|---|---:|---:|
| `auth` | 3 / 3 | 1.0 |
| `cli` | 9 / 13 | 0.69 |
| `data` | 6 / 15 (excl. fixtures) | 0.4 |
| `config` | 2 / 5 | 0.4 |
| `react` | 5 / 9 | 0.56 |
| `router` | 2 / 8 | 0.25 |
| `schema` | 2 / 5 | 0.4 |
| `http` | 8 / 34 | **0.24 (lowest)** |
| `client` | 1 / 3 | 0.33 |
| `ui` | 1 / 1 (excl. CSS) | 1.0 (but see file-count caveat above — one file, one test) |
| `testing` | 2 / 1 | 2.0 (meta-package testing its own harness heavily, reasonable) |

**Verdict:** ratio alone is a weak signal (a well-factored file needs fewer
tests than a sprawling one), but `@kwiva/http`'s combination of *largest
file count* and *lowest ratio* is the one instance where the two signals
compound into a real risk worth Phase 4 attention, particularly for the
`adapter/*` files, which are also the files most likely to hide the
engine-leakage pattern from §3.

## 8. Naming: `Row` vs. model instance vs. plain object across the data/http boundary

Not fully verified within this pass — `@kwiva/data`'s `Row`/hydrated-model
naming and `@kwiva/http`'s controller-level request/response payload naming
were read independently but not diffed against each other function-by-
function. This is exactly the kind of boundary inconsistency (Fowler's
*Data Clumps* / *Feature Envy* smells, per the `code-review` skill's
baseline) that tends to hide at package seams rather than inside any one
package's own tests. Flagged for Roadmap Phase 4 as a dedicated task:
trace one full request (`defineController` → `defineModel` query → JSON
response) end to end and confirm the same conceptual "row" is named and
shaped consistently at every hop.

## Consistency findings summary

| ID | Dimension | Packages affected | Severity |
|---|---|---|---|
| F-CON-01 | Unused declared dependencies | `auth`, `react` (×2), `ui`, `testing` (×2) | Medium (mechanical fix, real cleanup debt) |
| F-CON-02 | Structural-seam pattern applied inconsistently in manifest | `react` (vs. `client`'s correct treatment) | Low |
| F-CON-03 | Engine-hiding violated | `data`, `react`, `ui`; `http` unverified | High (`data`), Medium (`react`, `ui`), Unverified (`http`) |
| F-CON-04 | `defineX` naming used for a config passthrough | `ui` (`defineTheme`) | Informational |
| F-CON-05 | Error-handling shape not fully verified across packages | `config`, `auth`, `client`, `cli`, `ui` | Unverified — audit task, not yet a finding |
| F-CON-06 | File organization not yet scaled to responsibility | `ui` | Medium (pre-emptive — fix before `studio` lands) |
| F-CON-07 | Request/response "row" naming not diffed across the data↔http seam | `data`, `http` | Unverified — audit task |
