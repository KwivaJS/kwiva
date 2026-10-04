# Refactoring Roadmap

Batches are numbered `R1`–`R18` (an "R-series," deliberately distinct from
the repo's own `B001`–`B048` implementation-plan numbering in `AGENTS.md`,
so this roadmap can be tracked without colliding with or renumbering
existing history). Each batch follows the `writing-plans` skill's
discipline: exact files, exact interfaces where new code is introduced, no
placeholder steps ("add appropriate handling" does not appear anywhere
below). Phases are ordered by risk/dependency, not by severity alone — Phase
1 is intentionally all-mechanical so it can land fast and build confidence
in the review before Phase 2's judgment-call work begins.

## Global constraints (apply to every batch)

- No batch changes a package's `dependencies`/`devDependencies` without a
  corresponding pass of `bun run check` (typecheck) and the affected
  package's test suite, both green, before commit.
- No batch introduces a new third-party dependency without checking it
  against ADR-0016's Engines/References split first — if it's a genuine
  engine, it needs an ADR (or an amendment to an existing one) in the same
  batch, not a follow-up.
- Every ADR edit is a real MADR-format edit (Status/Context/Decision/
  Consequences, per the `architecture-decision-records` skill) — not a
  silent table-cell change with no rationale.
- Commit granularity: one commit per batch minimum; batches with multiple
  independent file changes (e.g. R1's six dependency fixes) may split into
  one commit per package if that's easier to review, but should not be
  squashed into a single "misc fixes" commit that hides what changed and
  why.

---

## Phase 1 — Mechanical fixes and the one High-severity bug (R1–R6)

Goal: land everything that is unambiguous, low-risk, and doesn't require a
design decision, plus the one High-severity engine leak, so the codebase's
easy debt is gone before Phase 2's judgment calls begin.

### R1 — Remove unused declared dependencies

**Files:**
- Modify: `packages/auth/package.json` — remove `@kwiva/core`
- Modify: `packages/react/package.json` — remove `@kwiva/core`; move
  `@kwiva/client` from `dependencies` to `devDependencies`
- Modify: `packages/ui/package.json` — remove `@kwiva/data`
- Modify: `packages/testing/package.json` — remove `@kwiva/core` and
  `@kwiva/config`

**Steps:**
1. For each file above, re-run the verification grep from
   `03-package-by-package-review.md`'s headline table
   (`grep -rn "@kwiva/<name>" packages/<pkg>/src/`) to reconfirm zero
   non-comment hits immediately before editing — dependencies can change
   between the review pass and execution.
2. Edit the `package.json`.
3. Run `bun install` at the workspace root to update the lockfile.
4. Run `bun run check` (typecheck) for the affected package — confirm no
   new type errors appear (none are expected; these are unused imports by
   definition).
5. Run the affected package's test suite.
6. Commit: `fix(deps): remove unused declared dependencies (auth, react, ui, testing)`.

**Verification:** `test/functionality/graph.test.ts` still passes (it only
checks used-and-declared, so this is a pure narrowing); manual re-grep
confirms zero remaining hits.

**Risk:** Very low. These are provably unused per the grep evidence in file
03; the only way this breaks something is if a file was missed by the
grep pattern (e.g. a dynamic `import()` with a template string) — worth one
extra check: `grep -rn "import(" packages/{auth,react,ui,testing}/src/` to
rule that out before committing.

### R2 — Add the dependency-graph completeness test

**Files:**
- Modify: `test/functionality/graph.test.ts`

**Interfaces:**
- Produces: a new assertion (or new `it()` block) that later batches and CI
  rely on to prevent R1's problem from recurring.

**Steps:**
1. Read the existing test's package-loading helper (it already reads every
   `packages/*/package.json`'s `dependencies` field for the acyclicity
   check) — reuse that same loading code rather than duplicating it.
2. Add a helper that, for each package, greps its `src/` directory
   (excluding `*.test.ts`) for `@kwiva/[a-z-]+` specifiers in `from "..."`
   and `import("...")` positions, and collects the unique set.
3. Add an assertion per package: the set of `@kwiva/*` packages referenced
   in non-test source equals the set declared in `dependencies` (not a
   superset, not a subset) — i.e., both "declared but unused" and "used but
   undeclared" fail the test.
4. Run the new test against the post-R1 tree — it should pass cleanly,
   confirming R1 was complete.
5. Commit: `test(graph): assert declared dependencies match actual imports`.

**Verification:** the test fails if you temporarily reintroduce one of
R1's removed lines locally, then passes again once removed — confirm this
by hand once before committing, then revert the manual check.

**Risk:** Low. The main risk is false positives from type-only imports
(`import type { X } from "@kwiva/y"`) that some tooling might not resolve
the same way as value imports — write the grep pattern to catch both
`import type` and `import` forms (both already appear as literal `from
"@kwiva/..."` text regardless of the `type` keyword, so a plain substring
grep handles this correctly without special-casing).

### R3 — Fix the `@kwiva/data` engine leak (`buildTable`)

**Files:**
- Modify: `packages/data/src/index.ts`
- Modify: `packages/data/src/drizzle-adapter.ts` (only if any internal
  caller needs an updated import path after the public export is removed —
  check `packages/data/src/migrate.ts` first)

**Interfaces:**
- Removes: the public export of `buildTable`, `createTableStatements`,
  `dropTableStatement`, `allColumns` from `@kwiva/data`'s `index.ts`.
- `buildTable` remains defined in `drizzle-adapter.ts` and remains callable
  from other files *inside* `packages/data/src/` (e.g. `migrate.ts`) via a
  relative import (`./drizzle-adapter.js`), just not from `index.ts`.

**Steps:**
1. Confirm (re-run) `grep -rn "buildTable\|createTableStatements\|dropTableStatement\|allColumns" packages/*/src/` outside `packages/data/` returns nothing — reconfirm no external caller exists before removing the public export.
2. In `packages/data/src/index.ts`, delete the line:
   `export { createTableStatements, dropTableStatement, buildTable, allColumns } from "./drizzle-adapter.js"`.
3. Confirm `packages/data/src/migrate.ts` (the one known internal
   consumer, per `buildTable`'s own doc comment referencing "the migration
   engine (B020)") still imports these functions directly from
   `./drizzle-adapter.js`, not from `./index.js` — if it currently imports
   from `index.js`, change it to import directly from the adapter file.
4. Run `bun run check` for `@kwiva/data` — expect success (this is a
   narrowing of the public surface, not a behavior change).
5. Run `packages/data`'s test suite, including `data.test.ts` and
   `migrate.test.ts` specifically.
6. Commit: `fix(data): stop exporting Drizzle-typed buildTable from public API (ADR-0016)`.

**Verification:** run `tsc --emitDeclarationOnly` (or the package's normal
build step) and inspect the emitted `packages/data/dist/index.d.ts` — it
should no longer reference `SQLiteTableWithColumns` or any other
`drizzle-orm` type. This is the concrete, checkable definition of "the leak
is fixed."

**Risk:** Low-medium. The only way this is a breaking change is if some
external consumer (an app, or a future `@kwiva/mcp`/`@kwiva/studio` stub's
planned implementation) was expected to call `buildTable()` directly for
introspection. Nothing in the current codebase does. If a future package
genuinely needs the typed table object (not just the SQL strings), that's a
new, deliberate public API to design with an explicit Kwiva-owned wrapper
type (per the coding standard, Rule 3) — not a reason to keep the current
leaking export around "just in case" (that would itself be the
Speculative Generality smell the `code-review` skill's baseline flags).

### R4 — Land ADR-0024 and update ADR-0005/ADR-0016 (routing reclassification)

**Files:**
- Create: `docs/framework/adr/0024-tanstack-router-engine-reclassification.md`
- Modify: `docs/framework/adr/0005-tanstack-router-reference-only.md`
  (Status line only)
- Modify: `docs/framework/adr/0016-engines-hidden-references-zero-dependency.md`
  (move the two TanStack Router entries from the References table to the
  Engines table)
- Modify: `docs/framework/frontend/01-routing.md` (add the explicit
  runtime-split section described in `06-target-architecture.md`, §3's
  final paragraph)

**Steps:**
1. Write ADR-0024 following the MADR template: Status `Accepted`; Context
   = the content of `02-routing-architecture-discrepancy.md` in this
   bundle, condensed to the ADR's usual length; Decision = "TanStack Router
   (`@tanstack/react-router`, `@tanstack/router-core`) is reclassified from
   Reference to Engine, owned exclusively by `@kwiva/react`. `@kwiva/router`
   continues to own its independent matcher/history/search/loader
   implementation, used for SSR-time and pre-hydration route resolution;
   `@kwiva/react` wires that authoring layer onto the TanStack Router
   engine for client-side matching, history, and `RouterProvider`."
   Consequences = "A version pin on `@tanstack/react-router` now exists and
   rides `@kwiva/react` releases. `no-engine-imports.test.ts`'s existing
   `ENGINE_OWNERS` entries for these two packages are now correct as
   written and need no further change. `docs/framework/07-feature-catalog.md`'s
   routing rows should be re-read against this split (tracked as R17 in
   Phase 4, not part of this batch)."
2. Edit ADR-0005's Status line to: `Accepted (zero-dependency clause
   superseded by ADR-0024; file-based routing, typed params, and
   @kwiva/router-owns-authoring decisions remain in force)`.
3. Edit ADR-0016: move the `tanstack router` and `tanstack query` — wait,
   query was already correctly an Engine — move only the `tanstack router
   → @kwiva/router ergonomics (ADR-0005)` row from the References table to
   the Engines table, updating its description to `tanstack router →
   @kwiva/react (ADR-0024)`.
4. Add the runtime-split section to `docs/framework/frontend/01-routing.md`
   per `06-target-architecture.md`'s directive: a short table or paragraph
   stating exactly which of `@kwiva/router`'s exports (`matchPath`,
   `matchRoutes`, `runLoaders`, etc.) are exercised by `@kwiva/react` at
   which point in the request lifecycle (SSR-time match, pre-hydration)
   versus which concerns the TanStack Router engine owns at runtime
   (client-side matching, history, `RouterProvider`, loader dispatch,
   preloading) — this requires reading `packages/react/src/router.ts` and
   `packages/react/src/ssr-handler.ts` once more, closely, to state the
   split accurately rather than approximately; do not guess at this step.
5. Commit: `docs(adr): reclassify TanStack Router as an engine (ADR-0024)`.

**Verification:** `grep -rn "zero dependency" docs/framework/adr/0005-*.md docs/framework/adr/0016-*.md` should return nothing referencing TanStack Router after this batch (R6 turns this into an automated check).

**Risk:** Low — this is a documentation correction with no code change. The
only real risk is writing step 4 (the runtime-split explanation)
inaccurately; if the closer read in step 4 reveals the split is different
from what file 02 inferred, update file 02's characterization too rather
than forcing the ADR to match a possibly-wrong inference.

### R5 — Fix example app dependency hygiene and stray debug statement

**Files:**
- Modify: `examples/01-todo-app/src/ui/pages/index.tsx` (remove
  `console.log("data", data)`)
- Modify: `examples/01-todo-app/package.json` (address the
  `@tanstack/react-query` dependency — see step 2)

**Steps:**
1. Remove the `console.log` line from `TodosPage`.
2. For the `package.json` dependency: this batch's action depends on
   whether R7 (below, the `@kwiva/react` public-type audit) confirms the
   `QueryClient` leak. If R7 lands first and wraps the type, re-run `tsc`
   on the example app with the dependency removed — if it still
   typechecks, delete it. If R7 has not yet landed, leave the dependency in
   place for now but add a one-line comment above it in `package.json`
   (package.json comments aren't valid JSON — instead, add the note to
   `examples/01-todo-app/README.md` or a sibling doc) explaining it's a
   transitive type-resolution requirement pending R7, not a real usage.
3. Run the example app's smoke test (`examples/01-todo-app/smoke.sh`) and
   `tests/todos.test.ts`.
4. Commit: `fix(examples): remove debug log; document @tanstack/react-query dependency status`.

**Risk:** Very low.

### R6 — Add the docs-drift guard for the ADR/code contradiction pattern

**Files:**
- Create: `test/functionality/adr-docs-drift.test.ts`

**Steps:**
1. Write a test asserting `docs/framework/adr/0005-*.md` and
   `docs/framework/adr/0016-*.md` do not contain the case-insensitive
   substring "zero dependency" within two lines of "tanstack" (a simple
   line-window text check is sufficient — this does not need real NLP,
   just a guard against literally reintroducing the contradicted claim).
2. Run it against the post-R4 tree — confirm it passes.
3. Commit: `test(docs): guard against reintroducing the TanStack zero-dependency claim`.

**Risk:** Very low. This is a narrow, single-purpose regression guard, not
a general documentation-linting system — scope it exactly to the one
contradiction this review found, rather than trying to generalize it
prematurely (a general docs-vs-code drift checker is a much bigger project
and out of scope here).

---

## Phase 2 — `defineX` gaps in already-mature packages (R7–R10)

Goal: fill the three gaps identified as blocking (F-DX-02, F-DX-03) rather
than merely cosmetic, since they sit in packages (`http`) that already have
everything else they need.

### R7 — Audit and, if confirmed, fix the `@kwiva/react` `QueryClient` type leak

**Files:**
- Modify: `packages/react/src/hooks.ts` (or wherever `createQueryClient`
  and related exports live — confirm exact file via `grep -n
  "createQueryClient" packages/react/src/*.ts` first)

**Steps:**
1. Locate every exported function in `packages/react/src/index.ts`'s
   re-export chain whose return type could structurally resolve to a
   `@tanstack/react-query` type (`QueryClient`, `UseQueryResult`, etc.).
2. For each, check the emitted `.d.ts` (same technique as R3, step "run
   `tsc --emitDeclarationOnly`") to confirm whether the type is inferred
   raw or already wrapped.
3. For any confirmed raw leak, apply the coding standard's Rule 3: either
   stop exporting it publicly if nothing outside the package needs it, or
   wrap it in a Kwiva-owned type.
4. Re-run the example app's typecheck with `@tanstack/react-query` removed
   from its `package.json` (temporarily, in a scratch branch) to confirm
   the fix actually removes the transitive type dependency — this is the
   real acceptance test for this batch, not just "the wrapper type
   compiles."
5. Commit: `fix(react): stop leaking @tanstack/react-query types from public API`.

**Risk:** Medium — this is the one Phase 2 batch most likely to require a
genuine design decision (what does the wrapped type look like without
losing useful generic inference for consumers' `useQuery`-style calls?),
not just a mechanical fix. Budget real review time for this one.

### R8 — Implement `defineTask` in `@kwiva/http`

**Files:**
- Create: `packages/http/src/task/define-task.ts`
- Modify: `packages/http/src/index.ts` (export `defineTask` and its types)
- Modify: `packages/cli/src/templates.ts` (`taskTemplate` — change from a
  bare `export default async function` to a `defineTask(...)` call)
- Create: `packages/http/src/task/define-task.test.ts`

**Interfaces:**
- Produces: `defineTask(options: TaskOptions): Task`, where `TaskOptions`
  at minimum includes a `name: string`, a `handler: (ctx: RequestContext) =>
  Promise<void>` (reusing the same `RequestContext` type `@kwiva/auth`
  already imports from `@kwiva/http`, keeping the contract consistent with
  `defineController`/`defineMiddleware`'s existing use of that type), and a
  `schedule` field shaped consistently with however `defineApp`'s boot
  sequence will eventually dispatch tasks (confirm this against
  `defineApp`'s existing options shape in `packages/http/src/define-app.ts`
  before finalizing the type, so `defineTask` composes with the boot
  sequence it must eventually register into — do not design it in
  isolation from `defineApp`).
- Consumes: `RequestContext` (existing type, `@kwiva/http`).

**Steps:**
1. Read `packages/http/src/define-app.ts` in full to confirm exactly how
   it composes `defineController`/`defineMiddleware` instances today, so
   `defineTask` follows the identical registration shape (this keeps
   `defineApp`'s eventual `tasks: [...]` option, if/when added, consistent
   with how `controllers`/`middleware` are already accepted).
2. Write `define-task.test.ts` first (per the `writing-plans` skill's TDD
   discipline): a failing test asserting `defineTask({ name: "cleanup",
   handler: async () => {} })` returns an object with the expected shape.
3. Run the test, confirm it fails with "defineTask is not defined."
4. Implement `defineTask` in `packages/http/src/task/define-task.ts`,
   following `defineMiddleware`'s file structure as the closest existing
   analog (single-factory file, options validated, Kwiva-owned return
   type — no engine leak, per the coding standard's Rule 3).
5. Run the test again, confirm it passes.
6. Export `defineTask` and its option/return types from
   `packages/http/src/index.ts`.
7. Update `taskTemplate` in `packages/cli/src/templates.ts` to generate a
   `defineTask({...})` call instead of a bare function; update
   `packages/cli/src/commands/make-generators.test.ts` to assert the new
   template shape.
8. Commit: `feat(http): implement defineTask; update make:task generator to match`.

**Risk:** Medium — the exact shape of `TaskOptions.schedule` is a real
design decision (cron string? interval object? both?) that this roadmap
should not pre-decide beyond "confirm it against `defineApp`'s composition
shape" (step 1) — if `defineApp` doesn't yet have an opinion either,
treat the schedule format itself as a small, separate ADR-worthy decision
rather than inventing one inline during this batch.

### R9 — Implement `definePolicy`/`defineGate` in `@kwiva/http`

**Files:**
- Create: `packages/http/src/policy/define-policy.ts`
- Modify: `packages/http/src/index.ts` (export `definePolicy`/`defineGate`)
- Create: `packages/http/src/policy/define-policy.test.ts`

**Interfaces:**
- Produces: `definePolicy(options: { name: string; check: (ctx:
  RequestContext) => boolean | Promise<boolean> }): Policy`; `defineGate`
  as the composable-multiple-policies variant (confirm against ADR-0019's
  original description of the `defineGate` construct — re-read the ADR's
  text for this row specifically before finalizing the split between the
  two, since ADR-0019 lists them as a pair without fully specifying which
  handles single-check vs. composed-check cases).
- Consumes: `RequestContext` (existing `@kwiva/http` type).

**Steps:** same TDD discipline as R8 (test first, confirm failure,
implement, confirm pass, export, commit). Additionally: once implemented,
update `packages/cli/src/templates.ts`'s `policyTemplate` to call
`definePolicy(...)` instead of scaffolding a bare object, matching R8's
pattern for `defineTask` — land this as part of the same batch since it's
the identical mechanical change.

**Risk:** Medium, for the same "composed API shape" reason as R8.

### R10 — Prototype `defineModule`/`definePlugin` as a `defineApp` extension

**Files:**
- Modify: `packages/http/src/define-app.ts` (add an optional `modules`
  field to `defineApp`'s options)
- Create: `packages/http/src/module/define-module.ts`
- Create: `packages/http/src/module/define-module.test.ts`

**Steps:**
1. This batch is explicitly a **prototype**, per
   `06-target-architecture.md` §6, point 2 — its deliverable is a working
   `defineModule` that can register a controller and a model together
   through `defineApp`'s existing composition path, proving the "extend
   `defineApp`" approach works, not a complete plugin system.
2. Write the failing test first: a module that bundles one `defineModel`
   result and one `defineController` result, registered via
   `defineApp({ modules: [myModule] })`, and assert both end up reachable
   the same way they would if passed to `defineApp` directly (`models:
   [...]`, `controllers: [...]`).
3. Implement the minimal `defineModule` that satisfies this test —
   resist adding job/event/CLI-command registration in this batch even
   though the target architecture eventually wants it; that's a larger,
   separate ADR-worthy expansion once the model/controller case is proven.
4. Once this prototype is reviewed and accepted, write ADR-00XX (next
   available number after 0024) documenting the chosen mechanism formally,
   per `06-target-architecture.md` §6's instruction that this becomes its
   own ADR once prototyped.
5. Commit: `feat(http): prototype defineModule via defineApp's modules option`.

**Risk:** Medium-high — this is the one batch in the entire roadmap closest
to genuine new design, not remediation. Treat it as a spike: land the
prototype, get it reviewed, write the ADR from what was learned, and be
willing to revise the interface based on that review rather than treating
R10's first implementation as final.

---

## Phase 3 — Stub package sequencing groundwork (R11–R13)

Goal: put the groundwork in place so `events`/`queue`/`services`/`mcp`/
`studio` can be implemented later without re-litigating architecture
decisions this review already surfaced.

### R11 — Write the queue/event-bus engine ADR

**Files:** Create: `docs/framework/adr/00XX-queue-event-engine-choice.md`
(next available number).

**Steps:** This is a research-and-decide batch, not an implementation
batch — evaluate at least two real candidate engines against Kwiva's
existing constraints (Bun-native preferred, per `data`'s `bun:sqlite`
precedent; must support at-least-once delivery for the outbox pattern
ADR-0019's `defineEvent` implies) and write the ADR in MADR format with a
genuine Considered Options section, not a single foregone conclusion. This
roadmap does not pre-select the engine — that would defeat the purpose of
writing the ADR at all.

**Risk:** N/A (a documentation/decision batch, not a code batch) — but
flagged as the highest-*importance* batch in Phase 3, since R12/R13 and any
future `events`/`queue` implementation batch depend on its outcome.

### R12 — Mark the 5 CLI generators that bypass `defineX` as tracked-temporary

**Files:**
- Modify: `packages/cli/src/templates.ts` (`policyTemplate`,
  `eventTemplate`, `serviceTemplate` — `jobTemplate`/`taskTemplate` are
  handled by R8/R9's landing already, so only the 3 still-stub-backed ones
  remain after Phase 2)
- Modify: `AGENTS.md` (add each to the batch-tracking section)

**Steps:**
1. Add a `// TEMPORARY: scaffolds a plain object until defineEvent ships
   (see ADR-0019, tracked as [batch ref])` comment above each of the 3
   affected template functions (per the coding standard's Rule 8).
2. Add a corresponding line to `AGENTS.md` under whatever section tracks
   pending batches, referencing this roadmap's Phase 3/4 (wherever the real
   `defineEvent`/`defineService` implementation ends up scheduled once R11's
   ADR lands and a milestone is assigned).
3. Commit: `docs(cli): mark defineX-bypassing generators as tracked-temporary`.

**Risk:** Very low — pure documentation, no behavior change.

### R13 — Correct `AGENTS.md`'s stale `no-engine-imports` status note

**Files:** Modify: `AGENTS.md`.

**Steps:** Change the line describing `no-engine-imports` as "enforced
later by... (B013, ADR-0013)" to state it is already implemented in
`packages/cli/src/lint-rules.ts`'s `noEngineImports` function, with B013/
ADR-0013 noted as the origin of the requirement rather than a still-pending
gate.

**Risk:** Very low.

---

## Phase 4 — Cross-cutting audits (R14–R17)

Goal: resolve the four items file 04 flagged as **Unverified** rather than
asserted, since asserting them without checking would be exactly the
overconfidence the review brief warns against.

### R14 — `@kwiva/http` adapter engine-leak audit

**Files:** Read (no modification assumed until findings emerge):
`packages/http/src/adapter/bun.ts`, `packages/http/src/adapter/web-standard.ts`,
`packages/http/src/adapter/cloudflare-worker.ts`, `packages/http/src/types.ts`.

**Steps:** Apply the coding standard's Rule 3 checklist to every exported
function in `types.ts` and each adapter file. Produce a short findings note
(append to `04-cross-package-consistency-matrix.md`'s §3 table, replacing
"Unverified" with a confirmed answer) before deciding whether a fix batch
is needed. If a leak is found, it becomes its own R-batch, numbered
sequentially after R17.

### R15 — `@kwiva/http` adapter test coverage

**Files:** Read: the same three adapter files, plus
`packages/http/src/*.test.ts` and any adapter-specific tests found.

**Steps:** Confirm whether `web-standard.ts` and `cloudflare-worker.ts` have
dedicated tests (file 03 flagged this as unconfirmed from the file listing
alone — the file listing shows no obviously-named test file for either, but
a shared adapter test file testing all three via a table-driven test
wasn't ruled out). If genuinely untested, write the missing tests
(bite-sized, one behavior per test, per `writing-plans`) before this batch
is called done — do not just file a ticket.

### R16 — Error-handling shape audit

**Files:** Read: `packages/config/src/*.ts`, `packages/auth/src/*.ts`,
`packages/client/src/*.ts`, `packages/cli/src/*.ts`, `packages/ui/src/*.ts`.

**Steps:** For each, identify how errors are surfaced (thrown class?
returned result type? hook-based like `http`?) and record the answer in
`04-cross-package-consistency-matrix.md`'s §5 table. If two genuinely
different, both-legitimate patterns emerge (e.g. "data errors are thrown
classes; HTTP errors are hook-transformed into responses"), document both
as intentional in the coding standard (add a Rule 11) rather than forcing
one shape onto both. If an actual inconsistency emerges with no principled
reason (e.g. one package silently swallows errors where its siblings
throw), that becomes its own follow-up R-batch.

### R17 — Data↔HTTP "row" naming trace and feature-catalog re-read

**Files:** Read: one full request path end to end — pick one concrete
route in `examples/01-todo-app` (e.g. `GET /todos`), and trace
`defineController` → `defineModel` query → JSON response through
`packages/http/src/` and `packages/data/src/`. Also re-read
`docs/framework/07-feature-catalog.md`'s routing rows against R4's ADR-0024
split, per `02-routing-architecture-discrepancy.md`'s "Feature-parity
ledger integrity" paragraph.

**Steps:** Record findings in `04-cross-package-consistency-matrix.md`'s §8
row and in a short addendum to `02-routing-architecture-discrepancy.md` if
the feature-catalog re-read surfaces scope changes. This is a
verification-and-documentation batch; only open a fix batch if the trace
reveals an actual naming inconsistency, not a hypothetical one.

---

## Phase 5 — `@kwiva/ui` restructure ahead of `@kwiva/studio` (R18)

### R18 — Split `@kwiva/ui` into responsibility-scoped files

**Files:**
- Create: `packages/ui/src/theme/configure-theme.ts` (renamed from
  `defineTheme`, per the coding standard's Rule 6, paired with the F-DX-06
  fix)
- Create: `packages/ui/src/theme/defaults.ts`
- Create: `packages/ui/src/provider/kwiva-provider.tsx`
- Create: `packages/ui/src/data-table/data-table.tsx`
- Modify: `packages/ui/src/index.ts` (becomes a pure re-export barrel)
- Delete: the old monolithic `packages/ui/src/index.ts` implementation
  content (moved, not deleted-and-lost — every line goes to one of the new
  files above)

**Steps:**
1. Before splitting, write (if not already present) a characterization
   test that exercises the current `index.ts` end-to-end (provider render +
   `configureTheme`/`defineTheme` call + `DataTable` render) so the split
   has a safety net confirming behavior is unchanged.
2. Move the theme-related code (including the `defineTheme` → renamed
   `configureTheme` fix) into `theme/`.
3. Move the Mantine provider + color-scheme init script into `provider/`.
4. Move the `DataTable` implementation into `data-table/`.
5. Rewrite `index.ts` as a barrel: `export * from "./theme/configure-
   theme.js"; export * from "./provider/kwiva-provider.js"; export * from
   "./data-table/data-table.js";` (adjust to the package's actual module
   resolution convention — confirm `.js` extension usage against another
   already-split package like `@kwiva/http`'s `index.ts` for the exact
   convention to match).
6. Re-run the characterization test from step 1 — must still pass
   unchanged, confirming the split was behavior-preserving.
7. Update `04-cross-package-consistency-matrix.md`'s §6 table row for
   `ui` from "⚠️ flat despite growing responsibility" to "✅ split
   ahead of Studio."
8. Commit: `refactor(ui): split into theme/provider/data-table modules ahead of Studio`.

**Risk:** Low-medium. The main risk is the characterization test in step 1
not actually covering everything currently in the file — spend real time
on step 1 before touching any implementation code, since this batch's
entire safety argument rests on it.

---

## Roadmap summary

| Phase | Batches | Focus | Risk profile |
|---|---|---|---|
| 1 | R1–R6 | Mechanical fixes, engine leak, ADR correction | Low (mostly) |
| 2 | R7–R10 | `defineX` gaps in mature packages | Medium |
| 3 | R11–R13 | Stub-package groundwork | N/A / Low (decisions + docs) |
| 4 | R14–R17 | Verify the Unverified findings | Low (audits), variable if fixes emerge |
| 5 | R18 | `@kwiva/ui` restructure | Low-medium |

Recommended sequencing: Phase 1 first, in full, before anything else — it's
fast, low-risk, and clears the mechanical debt that would otherwise
distract review attention during Phase 2's real design work. Phase 3's R11
(the queue/event ADR) can run in parallel with Phase 2, since it has no
file dependency on it. Phase 4 can start any time after Phase 1 (it's pure
verification) but should complete before Phase 5, since R18's
characterization-test approach benefits from R16's error-handling-shape
findings if `@kwiva/ui` turns out to need its own error-shape decision
during the split.
