# Package-by-Package Review

17 `@kwiva/*` packages exist. 12 have real implementations; 5
(`events`, `mcp`, `queue`, `services`, `studio`) are intentional stubs
(`export {}`, marked "PROPOSED surface" in a header comment, with a single
placeholder `.test.ts`). Line counts and test-file counts below are exact
(`find … | xargs wc -l`); "health" is a qualitative call based on API
surface hygiene, dependency-declaration accuracy, and engine-leakage per the
`codebase-design` skill's deep/shallow-module and seam vocabulary.

## Dependency-declaration audit (headline table)

This is the single most concrete, mechanically-checkable finding in the
review: **every `@kwiva/*` cross-package import was grepped and diffed
against each package's declared `dependencies`.** `test/functionality/
graph.test.ts` already checks the graph is acyclic and that every declared
`@kwiva/*` dependency resolves to a real package — it does **not** check
that every declared dependency is actually used, or that every actually-used
dependency is declared. Both directions have real violations:

| Package | Declares (unused) | Evidence (zero non-comment references) | Severity |
|---|---|---|---|
| `@kwiva/auth` | `@kwiva/core` | `grep -rn "@kwiva/core" packages/auth/src/` → no hits at all, not even in comments | Low |
| `@kwiva/react` | `@kwiva/core` | same — zero hits anywhere in `packages/react/src/` | Low |
| `@kwiva/react` | `@kwiva/client` | one comment-only reference (`query.ts:10`), zero imports | Low |
| `@kwiva/testing` | `@kwiva/core` | zero hits | Low |
| `@kwiva/testing` | `@kwiva/config` | zero hits | Low |
| `@kwiva/ui` | `@kwiva/data` | zero hits | Low |

No package was found to *use* a `@kwiva/*` import without declaring it in
`dependencies` — the manifest problem here is entirely one-directional
(over-declaration, "just in case" deps left behind after a refactor), which
is good news: it means no published package is currently broken at install
time, only bloated. See F-PKG-01 for the fix and the regression test to add.

Two packages get this right on purpose and are worth calling out as the
model to follow, not a violation: `@kwiva/client`'s `package.json` puts
`@kwiva/data` and `@kwiva/http` under `devDependencies` (used only by
`client.test.ts`), while its actual runtime code depends on nothing but
`@kwiva/core` and `destr` — the file's own comment states the intent
explicitly ("Depends only on `@kwiva/core`... structurally here rather than
imported from `@kwiva/http`", `packages/client/src/types.ts:1-3`). That is
the "one adapter means a hypothetical seam" principle from `codebase-design`
in action: `@kwiva/client` defines the shape of an HTTP handler
*structurally* (a TypeScript interface it owns) instead of importing
`@kwiva/http`'s actual type, so it can be unit-tested and consumed without
ever pulling HTTP in. `@kwiva/react` uses the exact same technique for
`@kwiva/client` (`query.ts:10`'s comment: "Keeping it structural lets hooks
accept the fully-typed [client]") — but then, inconsistently, still lists
`@kwiva/client` as a hard runtime `dependency` in its `package.json` instead
of a `devDependency`. Same pattern, different manifest treatment — this is
the cross-package inconsistency to fix, not the structural-typing pattern
itself, which is good design and should be named explicitly in the coding
standard (see 05, "The structural-seam pattern").

### F-PKG-01 — no test catches unused declared dependencies
**Severity:** Medium · **Confidence:** Verified

`test/functionality/graph.test.ts` reads each package's `dependencies` field
and asserts (a) every `@kwiva/*` entry resolves to a real workspace package
and (b) the resulting graph has no cycles. It does not parse `src/` to
confirm each declared dependency is imported somewhere. Recommendation: add
a third test, `test/functionality/graph.test.ts`'s existing `describe`
block or a new `unused-dependencies.test.ts`, that greps each package's
`src/` (excluding `*.test.ts`) for `from "@kwiva/xxx"` / `import("@kwiva/
xxx")` specifiers and asserts the set of referenced `@kwiva/*` packages
equals the set declared in `dependencies` (not a superset). This is a
mechanical, cheap check that would have caught all six rows in the table
above and prevents recurrence.

---

## `@kwiva/core` — 943 lines, 6 source files, 1 test file

**Role:** the framework's true dependency-free leaf. Structured logging
(LogTape-backed, ADR-0022), request/tenant correlation via
`AsyncLocalStorage` (`context.ts`), PII redaction defaults, and the
`RouteRules` type contract shared by config and HTTP.

**Health: Good.** This is the cleanest package in the tree. Its public
surface (`index.ts`, 29 lines) is a deep module in the `codebase-design`
sense: a small, stable export list (`logger`, `configureLogger`,
`runWithCorrelation`, `getCorrelationScope`, plus types) sitting in front of
a 401-line LogTape configuration implementation
(`logger.ts`) that callers never need to understand. It correctly keeps
`correlationStore` (the raw `AsyncLocalStorage` instance) **un-exported**
from `context.ts` — only the `run`/`get` functions built on top of it are
public (`context.ts:16` vs. `index.ts`'s export list). That is exactly the
encapsulation discipline the review brief asks every package to have and
most don't quite manage (compare `@kwiva/data`'s `buildTable`, F-PKG-06,
below).

**Dependency health:** clean. `@logtape/logtape`, `@logtape/redaction`,
`picocolors` — all three are genuinely imported, all three are engines this
package alone owns (confirmed against `no-engine-imports.test.ts`'s
`ENGINE_OWNERS` map, which restricts `@logtape/*` to `packages/core`).

**Testing:** 1 test file (`logger.test.ts`, 207 lines) covering the
package's largest and riskiest file. `context.ts` (correlation scope) and
`route-rules.ts` have no dedicated tests — low risk given their size (35 and
109 lines) but worth a short test each for regression safety once
`definePolicy`/`defineGate` (F-DX-02) start consuming `RouteRules`.

**Recommended refactors:** none structural. Only the ADR-0019 gap already
covered in file 01 (F-DX-02) — this package needs a `defineX` surface for
policies/gates/modules/plugins eventually, but adding one prematurely, with
no consumer, would itself be the "speculative generality" smell the
`code-review` skill's baseline warns against. Wait for a real consumer
(Roadmap Phase 2).

---

## `@kwiva/schema` — 1,661 lines, 5 source files, 2 test files

**Role:** the field DSL (`f.string()`, `f.boolean()`, ...) and the Model
Intermediate Representation (IR) — the "frozen, additive-only" contract
(`ir.ts:5`, `AGENTS.md`) every downstream package (`data`, `http`, `react`)
builds against.

**Health: Good.** True leaf (zero `@kwiva/*` dependencies, confirmed by
`grep`). `makeFieldApi`/`makeRelationApi`/`makeValidationChain` are the
`makeX`-vs-`defineX` pattern flagged in file 01 (F-DX-07) — correct design,
undocumented convention. `IR_VERSION = 1` (`ir.ts:19`) with an explicit
freeze comment is a genuinely good practice worth generalizing: no other
package in the tree has an explicit, versioned, "additive-only from here"
contract marker, even though `@kwiva/http`'s `Controller`/`Middleware`
interfaces and `@kwiva/data`'s `Row`/`ModelHandle` types are just as
consumed cross-package and just as risky to break silently. See the coding
standard (05, "Contract freezes") for generalizing this pattern.

**Dependency health:** clean — `@standard-schema/spec` and `valibot`, both
correctly scoped to this package alone per `no-engine-imports.test.ts`.

**Recommended refactors:** none urgent. Consider: does `IR_VERSION`
actually gate anything at runtime (a check that a persisted/generated
artifact's IR version matches, with a clear upgrade error), or is it
currently informational only? If informational only, that's a real gap once
apps start persisting generated migrations/route-trees against a specific
IR version — worth a `test/types` check that the constant increments
whenever `ModelIR`'s shape changes non-additively (see Testing & Verification
Strategy, §"Contract-freeze tests").

---

## `@kwiva/config` — 660 lines, 7 source files, 2 test files

**Role:** `defineConfig` (module + entry overloads), the config-folder
loader, typed `config()`/`env()` readers, boot-time env validation
(ADR-0012, ADR-0020).

**Health: Good.** Correctly depends only on `@kwiva/core` (for
`RouteRulesMap`, re-exported at `packages/config/src/index.ts:26-28` — a
real, used import, unlike the phantom-dependency cases above). 3-overload
`defineConfig` (`define-config.ts:88/99/108`) is a reasonable, well-typed
API for the "module vs. entry" distinction ADR-0020 describes
(config-folder files vs. inline overrides).

**Recommended refactors:** none identified. This package is a good
reference for "small, focused, does one thing" — worth citing directly in
the coding standard as the file-organization exemplar (7 files, one clear
job each) versus `@kwiva/http`'s 42-file sprawl (see below).

---

## `@kwiva/data` — 4,898 lines, 21 source files, 6 test files

**Role:** `defineModel` + the Eloquent-grade query/CRUD runtime,
`KwivaCollection`, serialization (`hidden`/`visible`/`appends`/computed),
relation write handles, scopes, hooks/observers, transactions, migrations,
seeders. The largest single public API surface in the codebase by export
count (`index.ts` re-exports from 9 different internal modules).

**Health: Mostly good, one real engine-leakage bug.** The public surface is
broad but each piece maps to a real, named responsibility — this is
"deep" in the `codebase-design` sense for most of its exports (e.g.
`defineModel` hides an enormous amount: field DSL compilation, relation
resolution, SQL generation, hydration — behind one call). The one place it
breaks is:

### F-PKG-06 — `buildTable()` leaks a Drizzle-specific type through the public API
**Severity:** High · **Confidence:** Verified

`packages/data/src/drizzle-adapter.ts:153`:

```ts
export function buildTable(ir: ModelIR) {
	const columns: Record<string, ColumnBuilderBase> = {}
	// ...
	// internally calls sqliteTable(ir.name, columns) from drizzle-orm/sqlite-core
}
```

`buildTable` has no explicit return-type annotation, so TypeScript infers a
Drizzle-specific `SQLiteTableWithColumns<...>` return type. It is
re-exported directly from the package's public entry point:
`packages/data/src/index.ts`: `export { createTableStatements,
dropTableStatement, buildTable, allColumns } from "./drizzle-adapter.js"`.
The file's own header comment states the intent this violates: *"Owns every
Drizzle touchpoint for the data package (ADR-0016 — engine hidden)"*
(`drizzle-adapter.ts:1-2`). Concretely: any consumer that calls `buildTable()`
and assigns the result to a variable, or whose own function signature
returns it, will have `drizzle-orm`'s types appear in `@kwiva/data`'s
emitted `.d.ts` (built via `rolldown-plugin-dts`) — meaning `drizzle-orm`'s
type declarations must be resolvable wherever `@kwiva/data`'s types are
consumed, exactly the coupling ADR-0016 exists to prevent. This is the same
class of bug as the routing engine-leak (file 02), scoped to one function
instead of a whole dependency.

**Fix:** give `buildTable` an explicit, Kwiva-owned return type. Two
options: (a) if only the migration engine (`migrate.ts`, per the function's
own doc comment "Used by the migration engine (B020)") needs the real
Drizzle table object, stop exporting `buildTable` from the public
`index.ts` — keep it internal to `@kwiva/data`, since the doc comment
already says "execution in M1 goes through `db.run(sql…)`" (i.e., the raw
SQL string path, not the typed Drizzle object, is the one that matters at
runtime today); or (b) if it must stay public (e.g. for advanced escape-
hatch use), wrap the return in a branded `KwivaTable` type that is
structurally compatible but does not name `SQLiteTableWithColumns` in its
declared type. Recommend (a) — nothing in the current codebase calls
`buildTable` from outside `@kwiva/data` (`grep -rn "buildTable" packages/
*/src/` outside `data/` returns nothing), so removing it from the public
surface is a pure narrowing, not a breaking change to anything real yet.

**Testing:** 6 test files including `eloquent-parity.test.ts` and
`eager-scoping.test.ts` — the naming suggests real feature-parity testing
against the Laravel Eloquent reference ADR-0016 names, which is good
practice worth generalizing to other reference-inspired packages (`@kwiva/
http` should have an `elysia-parity.test.ts`; `@kwiva/router`, per file 02,
arguably needs one for the TanStack Router feature-catalog rows it's
actually responsible for once the reclassification lands).

**Recommended refactors:** fix F-PKG-06 (Roadmap Phase 1). No other
structural issues found; this is otherwise the best-tested package in the
tree relative to its size.

---

## `@kwiva/http` — 5,673 lines, 34 source files (7 subdirectories), 8 test files

**Role:** the framework HTTP kernel — `defineApp` (kernel/boot sequence),
`defineController`, `defineMiddleware`, `defineWebSocket`, `defineMacro`,
route rules, OpenAPI generation, security headers, content negotiation,
streaming/SSE, three runtime adapters (`bun`, `web-standard`,
`cloudflare-worker`).

**Health: Good, but the largest and most structurally complex package in
the tree — watch it.** At 5,673 lines / 34 files it is 1.9x `@kwiva/data`'s
size and 6x `@kwiva/config`'s. That size is mostly justified: it's genuinely
the framework's Elysia-reference HTTP layer, owning lifecycle, controllers,
middleware, WebSockets, three adapters, and Nitro composition — a wide
responsibility by design (ADR-0003, ADR-0016). Two real gaps:

- **F-DX-03** (file 01): `defineTask` is missing despite the CLI already
  scaffolding `src/app/tasks/**` toward it. This package is the natural
  home (task scheduling composes with the boot sequence `defineApp` already
  owns).
- **`definePolicy`/`defineGate`** (F-DX-02): more plausibly belong here than
  in `@kwiva/core`, next to `defineController`/`defineMiddleware`, since
  policies need `RequestContext` — an `@kwiva/http` type already imported by
  `@kwiva/auth`'s own policy-adjacent code (`packages/auth/src/tenancy.ts:8`:
  `import type { Resolver, RequestContext } from "@kwiva/http"`).

**Public/private boundary check:** `types.ts` (the package's type-only
barrel, `packages/http/src/types.ts:6-7`) re-exports `Controller`,
`ControllerBuilder`, `ControllerOptions`, `GuardOptions`, `Macro`,
`MacroOptions`, `Middleware`, `MiddlewareHooks`, `LifecycleStage`,
`BeforeHook`, `AfterHook`, `TransformHook`, `ResponseHook`, `ErrorHook`,
`StopHook`, `MacroFn`, `MacroApplyContext`, `Resolver` — a large, flat type
surface. This is not wrong (types need to be consumable), but it is worth
auditing once (Roadmap Phase 4) for any type that, like `buildTable`
above, structurally names an engine type (`nitropack`/`h3`) rather than a
Kwiva-owned one. Not confirmed as a bug here — flagged as **Unverified,
needs a dedicated pass** rather than asserted, since `http`'s adapters
(`adapter/bun.ts`, `adapter/cloudflare-worker.ts`, `adapter/web-standard.ts`)
are exactly the place engine leakage would be easiest to introduce and
hardest to notice, given how large the file set is.

**Testing:** 8 test files across 34 source files — the lowest test-to-
source ratio of any implemented package (0.24, vs. `@kwiva/config`'s 0.4,
`@kwiva/data`'s 0.4, `@kwiva/cli`'s 0.7). Given this package also carries
the most runtime-adapter surface (three platforms), this ratio deserves
attention in Roadmap Phase 4, particularly for `adapter/cloudflare-worker.ts`
and `adapter/web-standard.ts`, which have no adapter-specific test files
visible in the file listing.

---

## `@kwiva/auth` — 601 lines, 3 source files, 3 test files

**Role:** `defineAuth` (Better Auth engine wrapper), `defineTenancy`,
handler mounting.

**Health: Good**, one manifest issue (F-PKG-01: unused `@kwiva/core`
dependency). Correctly imports `@kwiva/config` and `@kwiva/http` only. Its
own `better-auth`/`@better-auth/*` dependencies are exactly the engines
`no-engine-imports.test.ts` restricts to `packages/auth` — correct
ownership. 1:1 test-file-to-source-file ratio (3/3) is the best in the
codebase.

**Recommended refactors:** drop the unused `@kwiva/core` dependency
(Roadmap Phase 1, mechanical).

---

## `@kwiva/client` — 379 lines, 3 source files, 1 test file

**Role:** the typed RPC client. Composes with `@kwiva/http`'s `compose(app)`
in-process (SSR-safe).

**Health: Excellent — the best-designed small package in the tree.** As
described above, this package demonstrates the structural-seam pattern
correctly: it depends only on `@kwiva/core` at runtime and defines its own
structural types (`types.ts`) for anything shaped like an HTTP handler,
rather than importing `@kwiva/http` itself. This is a genuinely deep module
(small public surface, `createClient`, hiding real behavior — in-process
composition, typed RPC dispatch) at a deliberately chosen seam (the
structural interface in `types.ts`, not a concrete import). This is the
package to hold up as the standard for "how to avoid an unnecessary
dependency edge" in the coding standard document (05).

**Recommended refactors:** none. Only inconsistency is external to this
package: `@kwiva/react` doesn't follow its example correctly (see
`@kwiva/react` below, and F-PKG-01).

---

## `@kwiva/react` — 1,286 lines, 9 source files, 5 test files

**Role:** `definePage`, the routing/SSR binding layer, TanStack Query
integration behind data hooks.

**Health: Needs the most remediation of any *implemented* package**, for
reasons already covered in depth:

- **File 02**: owns the routing-engine reclassification (TanStack Router
  imported directly as `RouterProvider`/`createRouter`, re-exported
  verbatim).
- **F-PKG-01**: declares `@kwiva/core` and `@kwiva/client` as dependencies
  with zero and comment-only usage respectively.

Beyond those two already-detailed issues: `query.ts`'s docblock says app
code should use "these helpers/hooks, never `@tanstack/react-query`"
directly (`query.ts:2`) — a correct intent, consistent with the CLI's
`ENGINE_MODULES` block-list — but the package's own `QueryClient` re-export
surface (`hooks.ts`, importing from `@tanstack/react-query`) needs the same
public-type audit recommended for `@kwiva/http` above: does
`createQueryClient()`'s return type structurally hide `QueryClient`, or
does it leak it the way `buildTable` leaks a Drizzle type? Given the
example app's `package.json` needing `@tanstack/react-query` as a direct
dependency purely for type resolution (file 02's downstream-evidence
section), the answer is very likely "it leaks it" — treat this as the same
finding as F-PKG-06, scoped to `@kwiva/react`'s `QueryClient` surface,
folded into Roadmap Phase 1 alongside the routing ADR fix.

**Recommended refactors (Roadmap Phase 1):** move `@kwiva/core` and
`@kwiva/client` to remove-or-devDependency per F-PKG-01; execute file 02's
ADR-0024 plan; audit and, if confirmed, wrap `QueryClient`'s public return
type the same way recommended for `buildTable`.

---

## `@kwiva/router` — 873 lines, 8 source files, 2 test files

**Role:** the owned router core — matcher, history, typed search params,
loaders, deferred streaming, `beforeLoad` guards, route-tree
scanning/codegen.

**Health: Good in isolation, scope-ambiguous in context of `@kwiva/react`**
(see file 02 in full). Zero third-party engine dependencies beyond
`@kwiva/core`/`@kwiva/schema` — internally, this package is exactly what
ADR-0005 asked for. The only action item here (beyond file 02's ADR work)
is documentation: once ADR-0024 lands, `packages/router/src/index.ts`'s
header comment (currently: *"The owned router core... File-based scanning/
codegen lands on top of this core"*) should gain one sentence stating
explicitly which of its own exports (`matchPath`, `matchRoutes`,
`runLoaders`, etc.) are actually exercised at runtime by `@kwiva/react`
today versus which exist for a future all-owned runtime path. Right now
that split lives only in the reviewer's head after reading both packages
side by side.

---

## `@kwiva/ui` — 564 lines, 2 source files (+ 1 CSS file), 1 test file

**Role:** the design system on Mantine 9 + Phosphor icons; `defineTheme`;
`DataTable` on TanStack Table v9.

**Health: Needs attention.** Three issues:

1. **F-PKG-01**: declares `@kwiva/data` as a dependency with zero usage
   anywhere in `packages/ui/src/`.
2. **F-DX-06** (file 01): `defineTheme`'s signature
   (`MantineThemeOverride → MantineThemeOverride`) is an identity
   passthrough that both violates ADR-0019's "no factory for pure
   configuration" carve-out and leaks a third-party (`@mantine/core`) type
   through a `defineX`-named public export — the same category of bug as
   F-PKG-06, just for a config value rather than a runtime object.
3. **Architectural question worth raising explicitly, not silently
   resolving:** `@kwiva/ui`'s only 2 source files (`index.ts`, 165+ lines
   inferred from the `defineTheme` line number, plus `index.test.ts`) house
   the entire Mantine provider setup, color-scheme init script, `DataTable`
   built on TanStack Table v9, and theme configuration — this is a much
   flatter file structure than every other package of comparable
   dependency count (`@kwiva/http` splits 34 files across 7 subdirectories
   for a similarly broad responsibility). Given `@kwiva/ui`'s own header
   comment already anticipates growth ("Ships the default look for
   generated Studio screens and page scaffolds"), and `@kwiva/studio` is
   currently a stub that will need to consume this package heavily once
   implemented, this package should be split *before* Studio scaffolding
   begins (Roadmap Phase 5), not after — splitting a 500-line single file
   under a live `@kwiva/studio` dependency is much riskier than splitting
   it now while it has exactly one consumer path (the example app's one
   page).

**Recommended refactors:** drop unused `@kwiva/data` dependency (Phase 1);
rename or re-scope `defineTheme` (Phase 1, paired with the F-DX-06 fix);
plan the file split ahead of Studio work (Phase 5).

---

## `@kwiva/cli` — 2,738 lines, 13 source files, 9 test files

**Role:** `defineCommand`, the `make:*` scaffolding generators, `kwiva
dev`/`build`/`check`/`db`/`preview`, the convention lint gates
(`no-engine-imports`, `defineXFileConventions`), the prompt layer
(`@clack/*`, ADR-0023).

**Health: Good structurally, one systemic consistency issue already
detailed in file 01.** The best test-to-source ratio of any multi-file
package (9/13 ≈ 0.7). Its dependency list is, correctly, effectively every
other `@kwiva/*` package (`cli` is the one package the acyclic-graph rule
*expects* to depend on everything, since it scaffolds and orchestrates
across the whole framework — this is not a "god package" smell here, it's
the package's actual job, and it sits at the top of the dependency graph
with nothing depending back on it, so it cannot introduce a cycle).

**F-DX-03 / generator-convention gap (already detailed in file 01):** 5 of
10 `make:*` generators (`policy`, `job`, `task`, `event`, `service`)
deliberately scaffold plain functions/objects instead of `defineX(...)`
calls, because the packages that would back those factories
(`@kwiva/queue`, `@kwiva/events`, `@kwiva/services`, and `@kwiva/http`'s
missing `defineTask`) don't exist yet. This is a reasonable interim
compromise (`packages/cli/src/templates.ts:91-142`), but it is currently
invisible — nothing marks these 5 generators as "temporary, will change
shape once the backing factory ships." Recommendation: add a one-line
`// TEMPORARY (Mn): scaffolds a plain function until defineJob ships —
see docs/framework/adr/0019...` comment above each of the 5 affected
template functions, and a matching entry in `AGENTS.md`'s batch-numbering
section so `make:job`'s output shape is a tracked, expected-to-change
artifact, not an accidental permanent inconsistency (Roadmap Phase 2, ties
directly to landing `defineJob`/`defineEvent`/`defineService`/`defineTask`).

**Other note:** `AGENTS.md` states the `no-engine-imports` gate is
"[e]nforced later by the... oxlint gate (B013, ADR-0013)" — but
`packages/cli/src/lint-rules.ts`'s `noEngineImports` function already
implements this check today, ahead of the oxlint migration. `AGENTS.md` is
stale on this point (Informational — a one-line doc fix, Roadmap Phase 1
quick wins).

---

## `@kwiva/testing` — 232 lines, 1 source file, 2 test files

**Role:** `withApp` in-process test-harness kernel, `defineFactory`,
re-exports of `@kwiva/data`'s `resetModels`/`syncModels`/`models` for test
ergonomics.

**Health: Needs manifest cleanup, otherwise fine for its current size.**
F-PKG-01 applies twice here: `@kwiva/core` and `@kwiva/config` are both
declared with zero usage. Also see F-DX-04 (file 01) — `defineFactory`
living here vs. the ADR-0019-preferred `@kwiva/data` location is this
package's one open architecture question, not a bug.

**Recommended refactors:** drop both unused dependencies (Phase 1); resolve
F-DX-04's placement question (Phase 2, paired with the `@kwiva/data`
migration/factory work already planned there).

---

## Stub packages — `@kwiva/events`, `@kwiva/mcp`, `@kwiva/queue`,
`@kwiva/services`, `@kwiva/studio` (7 lines each: 1-line comment + `export
{}`, plus a 1-assertion placeholder test)

**Role (per ADR-0019 and each package's own header comment):** `defineEvent`
+ outbox delivery; `defineMcpTool`; `defineJob` + queue dispatch;
`defineService`; `defineStudioScreen` + generated admin screens.

**Health: N/A — not yet started, and correctly labeled as such** ("PROPOSED
surface" comment in each `index.ts`). This is not a finding against the
packages themselves; it is a scope/sequencing fact the rest of this review
depends on. Two things worth stating plainly rather than leaving implicit:

1. **Dependency graph readiness.** Each stub's `package.json` already
   declares its intended dependencies correctly and consistently with the
   rest of the graph (`events` → `core`, `data`; `queue` → `core`, `events`;
   `mcp` → `core`, `data`, `http`; `services` → `core`; `studio` → `react`,
   `ui`, `data`) — when implementation begins, `test/functionality/
   graph.test.ts` will not need to change, only `no-engine-imports.test.ts`'s
   `ENGINE_OWNERS` map will need new rows for whatever queue/event-bus
   engine gets chosen (not yet decided in the ADR set — no ADR currently
   names a queue/outbox engine the way ADR-0009 names Better Auth or
   ADR-0002 names Nitro; this is a real open decision, not an oversight,
   flagged for the Target Architecture doc, §"Open engine decisions").
2. **`@kwiva/queue` depends on `@kwiva/events`, not the reverse** — this
   ordering (events are the primitive, queue is a delivery mechanism for
   them) matches ADR-0019's table description of jobs vs. events as
   separate constructs and should be preserved when implementation starts;
   it would be an easy, subtle mistake to build the queue first and have
   events depend on it instead, inverting the intended direction.

**Recommended refactors:** none (there is no code to refactor). Sequencing
guidance lives in Roadmap Phase 3.

---

## `examples/01-todo-app` (not a package, but reviewed as the one
end-to-end proof of the framework)

**Health: Mostly clean, two small issues.** The app's actual source code
(`src/bootstrap/app.ts`, `src/app/models/todos.ts`, `src/ui/pages/index.tsx`,
`src/main.tsx`) imports **only** `@kwiva/*` packages — the "app code imports
only `@kwiva/*`" hard rule (AGENTS.md) is genuinely honored in the one place
it's tested end-to-end. Two issues:

1. Already covered in file 02: `package.json` declares `@tanstack/
   react-query` as a direct dependency despite never importing it in `src/`
   — downstream evidence for the `@kwiva/react` type-leak finding above.
2. **Stray debug statement:** `src/ui/pages/index.tsx`'s `TodosPage`
   component contains `console.log("data", data)` — harmless in an example,
   but this file is also almost certainly the literal template the CLI's
   `kwiva create` (or a future `create-kwiva-app`) would clone or reference,
   so it should be held to the same bar as generated scaffolds. Low
   severity, one-line fix, Roadmap Phase 1 quick wins.

---

## Package health summary

| Package | Lines | Src / Test files | Health | Top issue |
|---|---:|---:|---|---|
| `core` | 943 | 6 / 1 | Good | none structural |
| `schema` | 1,661 | 5 / 2 | Good | contract-freeze pattern not generalized |
| `config` | 660 | 7 / 2 | Good | none |
| `data` | 4,898 | 21 / 6 | Mostly good | F-PKG-06 engine leak (High) |
| `http` | 5,673 | 34 / 8 | Good, watch size | F-DX-03 missing `defineTask`; test ratio |
| `auth` | 601 | 3 / 3 | Good | unused `@kwiva/core` dep |
| `client` | 379 | 3 / 1 | Excellent | none — reference exemplar |
| `react` | 1,286 | 9 / 5 | **Needs work** | routing/query engine leak + 2 unused deps |
| `router` | 873 | 8 / 2 | Good, scope-ambiguous | needs runtime-split doc |
| `ui` | 564 | 2 / 1 | Needs attention | unused dep, `defineTheme` leak, flat file structure |
| `cli` | 2,738 | 13 / 9 | Good | 5 generators bypass `defineX` (tracked, not silent) |
| `testing` | 232 | 1 / 2 | Needs cleanup | 2 unused deps |
| `events`/`mcp`/`queue`/`services`/`studio` | 7 each | 1 / 1 each | N/A (stub) | open engine decisions for queue/events |
