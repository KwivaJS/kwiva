# The `defineX` Convention — Full Audit

ADR-0019 (`docs/framework/adr/0019-definex-convention.md`, **Accepted**)
states the rule plainly: *"Every app-facing construct is a `defineX`
factory... New public construct ships a `defineX` plus a `make:` generator
(definition of done)."* It publishes a table mapping 18 constructs to
packages. This audit checks that table against what the source tree actually
exports.

Method: `grep -rn "export function define[A-Z]\|export const define[A-Z]\|export function make[A-Z]\|export const make[A-Z]" packages/*/src/` (recursive, tests excluded), cross-referenced against each package's public `index.ts` and against the CLI's `make:*` generator registry (`packages/cli/src/commands/make.ts`, `packages/cli/src/templates.ts`).

## Audit table

| # | Construct (ADR-0019) | ADR says | Actual | Status | Evidence |
|---|---|---|---|---|---|
| 1 | `defineApp` | `@kwiva/core` | `@kwiva/http` (`define-app.ts:82`) | **Misdocumented, not misimplemented** — see F-DX-01 | `packages/http/src/define-app.ts:82` |
| 2 | `defineConfig` | `@kwiva/config` | `@kwiva/config` (`define-config.ts:88/99/108`, 3 overloads) | ✅ Matches | `packages/config/src/define-config.ts` |
| 3 | `defineModel` | `@kwiva/data` | `@kwiva/data` (`define-model.ts:252`) | ✅ Matches | `packages/data/src/define-model.ts:252` |
| 4 | `defineController` | `@kwiva/http` | `@kwiva/http` (`controller/define-controller.ts:324`) | ✅ Matches | `packages/http/src/controller/define-controller.ts:324` |
| 5 | `defineMiddleware` | `@kwiva/http` | `@kwiva/http` (`middleware/define-middleware.ts:50`) | ✅ Matches | `packages/http/src/middleware/define-middleware.ts:50` |
| 6 | `defineAuth` | `@kwiva/auth` | `@kwiva/auth` (`index.ts:129`) | ✅ Matches | `packages/auth/src/index.ts:129` |
| 7 | `defineService` | `@kwiva/services` | **Not implemented** — package is `export {}` | ❌ Gap (expected — M0/stub) | `packages/services/src/index.ts` |
| 8 | `defineJob` | `@kwiva/queue` | **Not implemented** — package is `export {}` | ❌ Gap (expected — M0/stub) | `packages/queue/src/index.ts` |
| 9 | `defineEvent` | `@kwiva/events` | **Not implemented** — package is `export {}` | ❌ Gap (expected — M0/stub) | `packages/events/src/index.ts` |
| 10 | `definePolicy` / `defineGate` | `@kwiva/core` | **Not implemented anywhere.** `@kwiva/core` has zero `defineX` exports of any kind. | ❌ Gap — see F-DX-02 | `packages/core/src/index.ts` (logger/context/route-rules only) |
| 11 | `defineTask` | `@kwiva/http` | **Not implemented**, despite `@kwiva/http` being the largest, most mature package (42 files) | ❌ Gap — see F-DX-03 | no `defineTask` in `packages/http/src/**` |
| 12 | `defineCommand` | `@kwiva/cli` | `@kwiva/cli` (`router.ts:83`) | ✅ Matches | `packages/cli/src/router.ts:83` |
| 13 | `definePage` | `@kwiva/react` | `@kwiva/react` (`define-page.ts:108`) | ✅ Matches | `packages/react/src/define-page.ts:108` |
| 14 | `defineSeeder` | `@kwiva/data` | `@kwiva/data` (`seed.ts:125`) | ✅ Matches | `packages/data/src/seed.ts:125` |
| 15 | `defineFactory` | `@kwiva/data` | `@kwiva/testing` (`index.ts:136`), **not** `@kwiva/data` | ⚠️ Misplaced — see F-DX-04 | `packages/testing/src/index.ts:136` |
| 16 | `defineMigration` | `@kwiva/data` | **Not implemented.** `@kwiva/data` has `runMigrations`/`generateMigrations`/`generateMigrationsFromIR` (`migrate.ts`) but no `defineMigration` factory; migrations are scaffolded as raw `.sql` files (`make:migration` → `.sql`, not `.ts`) | ❌ Gap — see F-DX-05 | `packages/data/src/migrate.ts`, `packages/cli/src/commands/make.ts` (`scaffoldMigration`) |
| 17 | `defineModule` | `@kwiva/core` | **Not implemented** | ❌ Gap (no `@kwiva/*` package currently has a module/plugin registration surface at all — see F-DX-02) | — |
| 18 | `definePlugin` | `@kwiva/core` | **Not implemented** | ❌ Gap — see F-DX-02 | — |
| 19 | `defineMcpTool` | `@kwiva/mcp` | **Not implemented** — package is `export {}` | ❌ Gap (expected — M0/stub) | `packages/mcp/src/index.ts` |
| 20 | `defineStudioScreen` | `@kwiva/studio` | **Not implemented** — package is `export {}` | ❌ Gap (expected — M0/stub) | `packages/studio/src/index.ts` |

## Implemented factories not in ADR-0019's table

The table is not exhaustive; the following exist and are reasonable, but
should be added to the ADR so it stays the single source of truth:

| Factory | Package | Note |
|---|---|---|
| `defineTenancy` | `@kwiva/auth` (`tenancy.ts:65`) | Tenancy-first data access (ADR-0015) needed its own factory; reasonable, undocumented. |
| `defineWebSocket` | `@kwiva/http` (`ws.ts:100`) | Reasonable extension of the HTTP surface. |
| `defineMacro` | `@kwiva/http` (`controller/macro.ts:39`) | Elysia-style macro system (ADR-0003 reference). Reasonable. |
| `defineTheme` | `@kwiva/ui` (`index.ts:165`) | **Naming smell, not a gap** — see F-DX-06. |

## `makeX` naming collision

Three internal factory-producing functions are named `makeX`, which is a
*different* convention from the app-facing `defineX`:

- `makeFieldApi()` — `packages/schema/src/fields.ts:253`
- `makeRelationApi()` — `packages/schema/src/relations.ts:107`
- `makeValidationChain()` — `packages/schema/src/validation.ts:215`

These are correctly **not** app-facing (they build the internal `f.*`/`r.*`
builder objects handed to `defineModel`'s callback, not something an app
author calls directly), so `makeX` vs `defineX` is a legitimate and useful
distinction — but it is nowhere written down. ADR-0019 should gain one
sentence: *"`makeX` denotes an internal builder-API factory consumed by a
`defineX` callback, never called directly by app code; `defineX` denotes the
public, app-facing construct."* Without that sentence, a future contributor
has no way to know `makeFieldApi` isn't a missing app-facing factory, and the
CLI's own lint scan (`packages/cli/src/lint-rules.ts:158`,
`defineXFileConventions`) has no rule to distinguish the two either — see
F-DX-07.

## Findings

### F-DX-01 — `defineApp` lives in `@kwiva/http`, ADR-0019 says `@kwiva/core`
**Severity:** Low (documentation) · **Confidence:** Verified

`packages/http/src/define-app.ts:6` imports `type { Model } from "@kwiva/data"`
and composes config, models, HTTP, middleware, and providers (see its own
header comment, lines 1–4). `@kwiva/core` is the framework's one true
dependency-free leaf (`packages/core/package.json` depends on nothing but
`@logtape/*` and `picocolors`); giving it `defineApp` would force it to
depend on `@kwiva/data` and `@kwiva/http`, inverting the acyclic graph
`test/functionality/graph.test.ts` protects. **The implementation is
correct; ADR-0019's table is stale.** Recommendation: edit ADR-0019's table
row for `defineApp` to read `@kwiva/http`, with a one-line rationale
("depends on Model + HTTP composition; cannot live in the dependency-free
core leaf"). Do not move the code.

### F-DX-02 — `@kwiva/core` has no `defineX` surface at all
**Severity:** Medium · **Confidence:** Verified

ADR-0019 assigns `definePolicy`/`defineGate`, `defineModule`, and
`definePlugin` to `@kwiva/core`. None exist. `packages/core/src/index.ts`
exports only the logger, correlation context, redaction defaults, and route
rules (`packages/core/src/index.ts:1-29`) — a genuinely leaf, infrastructure-
only package. This is architecturally consistent with F-DX-01's conclusion
(core should stay dependency-free), but it means **three of ADR-0019's
eighteen constructs have no home that actually matches the dependency
constraints the codebase has since settled into**. Policies/gates need
`RequestContext` (an `@kwiva/http` type per `packages/auth/src/tenancy.ts:8`'s
own import), so `definePolicy`/`defineGate` more plausibly belong in
`@kwiva/http` alongside `defineController`/`defineMiddleware`, not core.
`defineModule`/`definePlugin` are genuinely cross-cutting (a module can
register models, controllers, jobs, and CLI commands at once) and may need
a new coordination surface — see Target Architecture, §"Module & Plugin
Registration".

### F-DX-03 — `defineTask` is missing from the framework's most mature package
**Severity:** Medium · **Confidence:** Verified

`@kwiva/http` is the largest package by far (42 source files, 5,673 lines)
and already implements 4 of the 6 `defineX` factories the ADR assigns to it
or its siblings, plus `defineWebSocket` and `defineMacro` beyond the ADR.
Yet `defineTask` — the scheduler/`kwiva task:run` construct the CLI's own
`make:task` generator (`packages/cli/src/commands/make.ts`, `scaffoldTask`)
already scaffolds toward — does not exist. The generated task file
(`taskTemplate`, `packages/cli/src/templates.ts:115-124`) is a bare
`export default async function task(...)`, not a `defineTask(...)` call.
This is the clearest case in the audit of the CLI's generators running
*ahead* of the runtime they scaffold for.

### F-DX-04 — `defineFactory` lives in `@kwiva/testing`, ADR-0019 says `@kwiva/data`
**Severity:** Low · **Confidence:** Verified

`packages/testing/src/index.ts:136` implements `defineFactory<TModel extends
Model>`. ADR-0019 groups it with `defineSeeder`/`defineMigration` under
`@kwiva/data`, following the Laravel model-factory precedent the ADR itself
cites as inspiration (`docs/framework/adr/0016...md`: "laravel → app shape,
config folder, console/queue/events grammar"). Two defensible readings:

- **Keep it in `@kwiva/testing`** (current state) if factories are only ever
  used from tests — but then the generated app scaffold
  (`packages/cli/src/templates.ts`, `factoryTemplate`) writes to
  `src/database/factories/`, a production `src/` path, not a test path,
  which is inconsistent with "testing-only."
- **Move it to `@kwiva/data`**, matching the ADR and the file-placement
  convention (`src/database/factories/**` sits next to
  `src/database/seeders/**`, which *is* `@kwiva/data`'s domain), and have
  `@kwiva/testing` re-export it for ergonomics (`export { defineFactory }
  from "@kwiva/data"`, the same re-export pattern `@kwiva/testing` already
  uses for `resetModels`/`syncModels`/`models`, `packages/testing/src/index.ts:23-24`).

Recommendation: move it (second option) — it keeps one authoring convention
consistent with the file-placement table, and `@kwiva/testing` already has
the re-export idiom in hand.

### F-DX-05 — `defineMigration` does not exist; migrations are raw `.sql`
**Severity:** Low (by design, but undocumented) · **Confidence:** Verified

`@kwiva/data`'s migration surface (`packages/data/src/migrate.ts`) is
IR-driven (`generateMigrationsFromIR`) and file-based
(`DEFAULT_MIGRATIONS_FOLDER`, `migrationsFolder`), and the CLI scaffolds
`src/database/migrations/<timestamp>_<n>.sql` — a `.sql` file, deliberately
outside the `defineX` grammar, because SQL migrations aren't TypeScript
constructs. This is very likely the *correct* call (Laravel, Rails, and
Drizzle Kit all treat migrations as generated artifacts, not authored
factories), but ADR-0019 currently lists `defineMigration` as if it will be
a factory, which it structurally cannot be for raw-SQL migration files.
Recommendation: amend ADR-0019 to drop `defineMigration` from the `defineX`
table with a note ("migrations are IR-generated SQL, not an authored
`defineX` construct — see ADR-0004, `docs/framework/data/02-migrations.md`").

### F-DX-06 — `defineTheme` names a config value, not a construct
**Severity:** Informational · **Confidence:** Verified

`packages/ui/src/index.ts:165`: `defineTheme(theme: MantineThemeOverride =
{}): MantineThemeOverride`. This is an identity-shaped passthrough — it
takes a `MantineThemeOverride` and returns the same shape. ADR-0019 itself
has an explicit carve-out for exactly this case: *"No factory for pure
configuration."* `defineTheme` reads as a configuration value dressed in
`defineX` naming for consistency's sake, not because it constructs a stable
framework object the way `defineModel` or `defineController` do (its return
type is a third-party Mantine type, `MantineThemeOverride`, itself a form of
engine-type leakage — see the Package Review's `@kwiva/ui` section, F-PKG-11).
Recommendation: either (a) rename to `configureTheme` to signal it is
config, not a construct, matching `defineConfig`'s carve-out, or (b) if kept
as `defineTheme`, give it real depth: validate/merge with framework defaults
and return a `KwivaTheme` type that does not name a Mantine type in its
public signature.

### F-DX-07 — the CLI's own `defineX` lint rule can't see any of this
**Severity:** Medium · **Confidence:** Verified

`packages/cli/src/lint-rules.ts:158`, `defineXFileConventions`, is a `kwiva
check` gate that enforces *file*-level `defineX` conventions (one factory
per file, discovery-based registration, lowercase naming — per ADR-0019's
"File conventions enforced" clause). It has no rule that cross-checks the
*existence* of a `defineX`/`make:` pair per construct, so none of F-DX-02
through F-DX-06 would be caught by `kwiva check` today, and neither would a
regression (e.g. someone deleting `defineController` without deleting
`make:controller`). Recommendation: add a repo-level (not per-app)
functionality test alongside `test/functionality/graph.test.ts` —
`test/functionality/definex-parity.test.ts` — that walks
`docs/framework/adr/0019-definex-convention.md`'s table (or a machine-
readable copy of it, see Roadmap Phase 3) and asserts each row's factory
exists as an export and each has a matching `make:*` registration in
`packages/cli/src/commands/make.ts`. This turns "definition of done" from a
sentence in an ADR into something CI actually enforces.

## Summary

- **7 of 18** ADR-0019 constructs match exactly (`defineConfig`,
  `defineModel`, `defineController`, `defineMiddleware`, `defineAuth`,
  `defineCommand`, `definePage`).
- **1** is correctly implemented but wrongly documented (`defineApp` — fix
  the ADR, not the code).
- **1** is implemented in the wrong package by the ADR's own logic
  (`defineFactory`).
- **1** should be removed from the `defineX` table entirely
  (`defineMigration` — it's generated SQL, not a factory).
- **1** naming smell, no functional bug (`defineTheme`).
- **5** are stub-package gaps that are expected at this milestone
  (`defineService`, `defineJob`, `defineEvent`, `defineMcpTool`,
  `defineStudioScreen`) but should be tracked, not silently implied by
  "PROPOSED surface" comments.
- **3** are real gaps in packages that are otherwise mature
  (`definePolicy`/`defineGate`, `defineTask`, `defineModule`/`definePlugin`)
  — these are the ones worth prioritizing before the stub packages, because
  their absence blocks other `defineX` constructs from composing (e.g. a
  controller cannot yet call a `definePolicy`-authored gate).
- **4** factories exist beyond the ADR's table and are reasonable
  (`defineTenancy`, `defineWebSocket`, `defineMacro`) or need a naming fix
  (`defineTheme`).
