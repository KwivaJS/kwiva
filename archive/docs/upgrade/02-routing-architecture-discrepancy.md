# Documentation vs. Implementation: The Routing Engine

Per the review brief's instruction to *"explicitly identify the discrepancy
and determine which should be authoritative... do not silently reconcile
contradictions,"* this is the single largest architecture/documentation
conflict found in the repository. It is written up on its own because it
touches two **Accepted** ADRs, a test file, a package.json, and the CLI's
own lint gate — and because the fix is a real engineering decision, not a
typo correction.

## The claim, in the framework's own words

**ADR-0005** ("Owned Router; TanStack Router as Reference", Accepted,
supersedes an earlier "Use TanStack Router" decision):

> **`@kwiva/router` implements the router; TanStack Router is reference-only
> (zero dependency).**
> ...Kwiva owns SSR orchestration (ADR-0006): request handler, streaming
> render, dehydration/hydration — mirroring the documented Router SSR
> utility *shape* (`createRequestHandler`-style boundary), **not importing
> it**.
> ...Router ergonomics evolve upstream — adopted as ideas through ADRs;
> **no version pin exists because there is no dependency.**

**ADR-0016** ("Engines Hidden, References Zero-Dependency", Accepted)
classifies TanStack Router explicitly under:

> **References (inspiration-only, zero dependency) — shape APIs and
> internals, never in the dependency tree:**
> - tanstack router → `@kwiva/router` ergonomics (ADR-0005)

Both ADRs are internally consistent with each other and both say the same
thing: TanStack Router informs the shape of `@kwiva/router`'s API, but the
real `@tanstack/react-router` / `@tanstack/router-core` npm packages should
never appear in `node_modules` as something Kwiva actually runs.

## What the code actually does

### `@kwiva/router` — faithful to the ADR

`packages/router/src/` (`scanner.ts`, `history.ts`, `search.ts`, `match.ts`,
`codegen.ts`, `loaders.ts`, `types.ts`) is a genuine from-scratch
implementation: its own path matcher, its own history adapters, its own
search-param validation, its own loader runner. Its `package.json` declares
only `@kwiva/core` and `@kwiva/schema` as dependencies — **zero** TanStack
packages. `grep -rn "@tanstack" packages/router/src/` returns nothing. This
half of the codebase does exactly what ADR-0005 describes.

### `@kwiva/react` — the real engine, imported directly

`packages/react/package.json` declares `@tanstack/react-query` **and**
`@tanstack/react-router` as real runtime `dependencies`. And
`packages/react/src/router.ts` doesn't just reference the shape — it
imports the running engine:

```ts
// packages/react/src/router.ts:9-18
import {
	Outlet,
	RouterProvider,
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	notFound,
	redirect,
} from "@tanstack/react-router"
```

...and its own header comment names the pattern outright (line 1–3):

> *"React routing binding — maps Kwiva `definePage` specs onto a TanStack
> Router route tree (**the hybrid: owned authoring surface, TanStack
> engine**)."*

The same file then **re-exports TanStack Router's own public API verbatim**
under the `@kwiva/react` namespace (`packages/react/src/router.ts:22-35`):
`Link`, `Outlet`, `RouterProvider`, `useLoaderData`, `useMatch`,
`useNavigate`, `useParams`, `useRouter`, `useRouterState`, `useSearch`,
`createBrowserHistory`, `createMemoryHistory`, `redirect`, `notFound` — all
sourced from `@tanstack/react-router`, not from `@kwiva/router`.
`packages/react/src/ssr-handler.ts:8` imports `RouterProvider` from
`@tanstack/react-router` a second time for SSR rendering.

### The test suite has already been updated to match the code, not the ADRs

`test/functionality/no-engine-imports.test.ts`'s `ENGINE_OWNERS` map
(lines ~34–39) lists:

```ts
"@tanstack/react-query": ["packages/react"],
"@tanstack/react-router": ["packages/react"],
"@tanstack/router-core": ["packages/react", "packages/router"],
```

This is the vocabulary of ADR-0016's **Engines** category ("configured by
Kwiva, never imported by app code") — i.e., someone has already,
deliberately, reclassified TanStack Router from *Reference* to *Engine* at
the test-infrastructure level. The same reclassification appears in the
CLI's app-facing lint gate: `packages/cli/src/lint-rules.ts:39-41` lists
`@tanstack/react-query`, `@tanstack/query-core`, `@tanstack/react-router`,
and `@tanstack/router-core` inside `ENGINE_MODULES` — the list of modules
**app code** is forbidden from importing directly, exactly the treatment
given to `drizzle-orm`, `better-auth`, and `nitropack` elsewhere in the same
list. Nobody, however, updated ADR-0005 or ADR-0016 to say so, and neither
ADR's Status line mentions this reversal.

### Downstream evidence: the example app's manifest

`examples/01-todo-app/package.json` declares `@tanstack/react-query` as a
direct `dependency`, even though `grep -rn "@tanstack" examples/01-todo-app/src/`
returns nothing — the app's source code never imports it. The most likely
explanation: `@kwiva/react`'s public `.d.ts` (emitted by rolldown-plugin-dts
from its actual TypeScript types) references `QueryClient` and related
TanStack Query types directly in its own exported signatures (e.g.
`createQueryClient()`'s return type), so `tsc`/bundlers require the real
package to be resolvable for type-checking even though the app never writes
`import ... from "@tanstack/react-query"`. This is the same "engine type
leak through the public surface" pattern documented for `@kwiva/data` in
the Package Review (F-PKG-06), now showing up one layer further out, in an
actual generated app. Notably, the app's `package.json` does **not**
similarly declare `@tanstack/react-router`, even though `@kwiva/react`'s
router surface (`RouterProvider`, `createKwivaRouter`, etc.) is used just as
directly in `main.tsx` — an inconsistency in its own right, suggesting the
`@tanstack/react-query` dependency was added ad hoc (to silence a type
error) rather than as a deliberate, documented policy.

## Why this happened (most likely reading)

ADR-0005 itself flags the cost of its own decision honestly: *"Reimplementation
cost: matcher + type-generation are Kwiva deliverables (scope risk R2)."*
Building a production-grade router — parallel loader dispatch, deferred/
streaming data, scroll restoration, preloading, typed `Link`, SSR
dehydration/hydration — from scratch, in addition to owning HTTP (Elysia-
style) and the toolchain pipeline (Vite+-style) that ADR-0016 already
commits to owning, is an enormous surface for one team. The pragmatic
outcome — reuse the battle-tested TanStack Router *engine* underneath, keep
`@kwiva/router`'s own matcher/codegen/search-validation as the *authoring*
layer apps actually touch — is a defensible engineering call. It is simply
undocumented. This is exactly the "engine, hidden" pattern ADR-0016 already
has a category for (nitropack/h3, drizzle-orm, better-auth are all real,
hidden, npm-installed engines wrapped by exactly one `@kwiva/*` package);
TanStack Router just needs to move into that category instead of remaining
in "References."

## What this costs if left unresolved

1. **Duplicated abstraction, unclear ownership.** Two route-matching systems
   exist in the tree (`@kwiva/router`'s `match.ts`/`scanner.ts`/`codegen.ts`
   and TanStack Router's own matcher, pulled in transitively). It is not
   obvious from reading the code which one actually resolves a URL to a
   page at runtime in `@kwiva/react` (evidence suggests TanStack's does, via
   `createRouter`/`createRoute` in `router.ts`, with `@kwiva/router`'s
   `matchPath`/`matchRoutes` used only for SSR-side resolution before
   hydration — but this needs to be confirmed and stated in one place, not
   inferred from two files).
2. **Bundle cost.** Apps ship both a bespoke router core and the full
   TanStack Router engine, when ADR-0005's premise was "own it, ship
   nothing extra."
3. **Contributor trust.** A new contributor reading ADR-0005 or ADR-0016
   first and the source second will conclude the code is broken or stale.
   It is neither — the *documentation* is stale. Per the review brief:
   silently fixing this by rewriting the ADRs without flagging it, or
   silently ripping out the TanStack dependency to match the ADRs without
   flagging it, are both wrong; the discrepancy has to be resolved as a
   visible decision.
4. **Feature-parity ledger integrity.** ADR-0016 makes feature parity with
   references/engines "a first-class contract... verified by QA" via
   `docs/framework/07-feature-catalog.md`. If the parity ledger was written
   assuming `@kwiva/router` needs to independently reach parity with
   TanStack Router's loader/preload/streaming feature set (a "reference"
   obligation), but the engine is actually doing that work already (an
   "engine" obligation is instead "wrap the full surface," which is a
   *different*, arguably smaller job), the ledger itself may be scoped
   wrong. This needs a direct read of `07-feature-catalog.md`'s routing
   rows against `@kwiva/router`'s actual feature set as part of the fix
   (Roadmap Phase 1, task 3).

## Recommended resolution

**Reclassify TanStack Router from Reference to Engine. Do not rip out the
dependency; correct the record.**

Rationale: the code already works this way, the test suite and CLI lint
gate already enforce it as an engine, and rebuilding parallel-loading,
streaming SSR, and preloading from scratch to honor a "zero dependency"
line in an ADR would be pure documentation-driven engineering — the review
brief explicitly warns against refactoring "to satisfy a theoretical design
principle" (§7) and against "preserv[ing] bad architecture for fear of
change" in the other direction too; here the *architecture* (hidden engine,
owned authoring layer) is sound, only its *classification* is wrong.

Concretely (see Roadmap Phase 1 for the batch breakdown):

1. **Write ADR-0024** ("TanStack Router Reclassified as Engine, Superseding
   ADR-0005's Zero-Dependency Clause"), status Accepted, superseding the
   zero-dependency clause of ADR-0005 specifically (ADR-0005's file-based
   routing, typed-params, and `@kwiva/router`-owns-authoring decisions all
   stand — only the "zero dependency" / "no version pin" claims are
   superseded). Follow the `architecture-decision-records` skill's MADR
   template: Context (this document), Decision (TanStack Router moves to
   ADR-0016's Engine list; `@kwiva/react` is its sole owning package, same
   pattern as `@kwiva/auth` owning `better-auth`), Consequences (a version
   pin now exists and rides `@kwiva/react` releases; `@kwiva/router` keeps
   its independent matcher/codegen/search-validation as the pre-hydration
   and SSR-time path, explicitly scoped as such, not as a competing runtime
   router).
2. **Update ADR-0005's Status line** to `Accepted (zero-dependency clause
   superseded by ADR-0024)`.
3. **Update ADR-0016's engine/reference tables**: move `@tanstack/react-
   router` + `@tanstack/router-core` from the References list to the
   Engines list, next to `@tanstack/query`.
4. **Document the split of responsibility explicitly**, in
   `docs/framework/frontend/01-routing.md`: exactly which concerns
   `@kwiva/router` owns at runtime (SSR-side matching before hydration,
   typed search validation, route-tree codegen/type generation) versus
   which concerns the wrapped TanStack Router engine owns at runtime
   (client-side matching, history, `RouterProvider`, loader dispatch,
   preloading). This is the one document a contributor should be able to
   read to stop needing to infer the split from two source files.
5. **Fix the example app's dependency hygiene**: either give `@kwiva/react`
   a branded/opaque public type for anything that currently leaks a real
   `QueryClient`/router type (closing the root cause), or, if that is
   deferred, explicitly document in `docs/framework/application/03-
   configuration.md` that generated apps must declare `@tanstack/react-
   query` (and, for consistency, `@tanstack/react-router`) as peer-type
   dependencies, so the omission of the router package from the example's
   `package.json` isn't just an oversight nobody noticed.
6. **Add a regression test**: `test/functionality/no-engine-imports.test.ts`
   already encodes the "engine" classification; add one assertion that
   `docs/framework/adr/0016-*.md` and `0005-*.md` do not still contain the
   literal string "zero dependency" next to "tanstack" once Phase 1 lands,
   so the ADRs and the enforcement code cannot silently drift apart again
   (see Testing & Verification Strategy, §"Docs-as-code checks").
