# Kwiva Implementation Plan

Derived from `docs/upgrade/` (files 00–09) — the codebase review bundle.
Every batch below cites exact files and interfaces from that review.

## Execution order and parallelism

```
                    ┌─────────────────────────────────────┐
                    │         PHASE 1 (R1–R6)             │
                    │   Mechanical fixes + engine leak     │
                    │   All low-risk, fast landing         │
                    └──────────────┬──────────────────────┘
                                   │
              ┌────────────────────┼────────────────────┐
              ▼                    ▼                     ▼
   ┌──────────────────┐  ┌────────────────┐  ┌────────────────────┐
   │  PHASE 2 (R7-R11)│  │ PHASE 3       │  │  PHASE 4 (R15-R18) │
   │  defineX gaps     │  │ (R12-R14)     │  │  Cross-cutting     │
   │  Medium risk      │  │ Stub groundwork│  │  audits            │
   │  Sequential core  │  │ Parallel-safe │  │  After Phase 1     │
   └────────┬─────────┘  └────────────────┘  └────────┬───────────┘
            │                                          │
            └──────────────────┬───────────────────────┘
                               ▼
                  ┌──────────────────────┐
                  │  PHASE 5 (R19)       │
                  │  @kwiva/ui restructure│
                  │  After Phases 2+4    │
                  └──────────────────────┘
```

### Parallelism rules

| Parallel group | Batches | Rationale |
|---|---|---|
| **Group A** (Phase 1) | R1, R3, R5 parallel; R2 after R1; R4 independent; R6 after R4 | Different packages, no overlap |
| **Group B** (Phase 2 core) | R7, R8, R9 parallel | Different packages (react, http/task, http/policy) |
| **Group C** (Phase 2 dependent) | R10 after R8; R11 after all Phase 2 | R10 builds on defineTask; R11 asserts post-Phase-2 state |
| **Group D** (Phase 3) | R12, R13, R14 parallel with Phase 2 | Documentation-only, no code dependency |
| **Group E** (Phase 4) | R15, R16, R17, R18 parallel after Phase 1 | Pure audit, each reads different packages |
| **Group F** (Phase 5) | R19 after Phase 2+4 | Needs R7 (type leak fix) + R17 (error findings) |

### Global constraints

- No `package.json` change without `bun run check` + tests green before commit.
- No new third-party dep without ADR-0016 Engines/References check.
- Every ADR edit is MADR-format.
- One commit per batch minimum.

---

## PHASE 1 — Mechanical Fixes and Engine Leak (R1–R6)

**Goal:** unambiguous, low-risk, no design decisions, plus one High-severity engine leak.

### R1 — Remove Unused Declared Dependencies

**Risk:** Very Low · **Parallel-safe:** Yes (with R3, R4, R5)

**Problem:** 6 phantom dependencies across 4 packages.

| Package | Unused dep | Evidence |
|---|---|---|
| `@kwiva/auth` | `@kwiva/core` | grep: zero hits in `packages/auth/src/` |
| `@kwiva/react` | `@kwiva/core` | zero hits in `packages/react/src/` |
| `@kwiva/react` | `@kwiva/client` | comment-only ref, zero imports |
| `@kwiva/ui` | `@kwiva/data` | zero hits |
| `@kwiva/testing` | `@kwiva/core` | zero hits |
| `@kwiva/testing` | `@kwiva/config` | zero hits |

**Files:**
- Modify: `packages/auth/package.json` — remove `@kwiva/core`
- Modify: `packages/react/package.json` — remove `@kwiva/core`; move `@kwiva/client` to devDependencies
- Modify: `packages/ui/package.json` — remove `@kwiva/data`
- Modify: `packages/testing/package.json` — remove `@kwiva/core` and `@kwiva/config`

**Steps:**
- [ ] Pre-flight re-grep for each dep to reconfirm zero hits
- [ ] Dynamic import check: `grep -rn "import(" packages/{auth,react,ui,testing}/src/`
- [ ] Edit each `package.json`
- [ ] `bun install` at workspace root
- [ ] `bun run check` — 0 new errors
- [ ] `bun test packages/auth packages/react packages/ui packages/testing`
- [ ] Commit: `fix(deps): remove unused declared dependencies`

**Depends on:** None · **Unblocks:** R2

---

### R2 — Add Dependency-Graph Completeness Test

**Risk:** Low · **After:** R1

**Problem:** Nothing catches "declared but unused" or "used but undeclared" deps.

**Files:**
- Modify: `test/functionality/graph.test.ts`

**Interfaces:**
- New `it()` block that greps each package's `src/` (excluding `*.test.ts`) for `@kwiva/[a-z-]+` in `from "..."` and `import("...")` positions
- Assertion: set of referenced `@kwiva/*` == set declared in `dependencies`

**Steps:**
- [ ] Read existing package-loading helper in graph.test.ts (reuse, don't duplicate)
- [ ] Add helper grepping `src/` for `@kwiva/*` specifiers in non-test files
- [ ] Add assertion per package: referenced set == declared set
- [ ] Run against post-R1 tree — should pass
- [ ] Confirm fails if R1's removals are temporarily reverted
- [ ] Commit: `test(graph): assert declared dependencies match actual imports`

**Depends on:** R1 · **Unblocks:** None (regression guard)

---

### R3 — Fix @kwiva/data Engine Leak (buildTable)

**Risk:** Low-Medium · **Parallel-safe:** Yes (with R1, R4, R5)

**Problem:** `buildTable()` has no explicit return type → TypeScript infers `SQLiteTableWithColumns<...>` from drizzle-orm → leaked through `index.ts` public export. (F-PKG-06, High severity)

**Files:**
- Modify: `packages/data/src/index.ts` — remove `buildTable`, `createTableStatements`, `dropTableStatement`, `allColumns` from public export
- Check: `packages/data/src/migrate.ts` — confirm it imports directly from `./drizzle-adapter.js` (not from `index.js`)

**Steps:**
- [ ] Re-grep: `grep -rn "buildTable|createTableStatements|dropTableStatement|allColumns" packages/*/src/` outside `packages/data/` — confirm zero external callers
- [ ] In `packages/data/src/index.ts`, delete the drizzle-adapter re-export line
- [ ] Confirm `migrate.ts` imports from `./drizzle-adapter.js` directly
- [ ] `bun run check` for `@kwiva/data`
- [ ] `bun test packages/data` including `migrate.test.ts`
- [ ] Verify: `tsc --emitDeclarationOnly` for `@kwiva/data` → `dist/index.d.ts` has no drizzle-orm types
- [ ] Commit: `fix(data): stop exporting Drizzle-typed buildTable from public API (ADR-0016)`

**Depends on:** None · **Unblocks:** None

---

### R4 — Land ADR-0024, Update ADR-0005/ADR-0016

**Risk:** Low · **Parallel-safe:** Yes (with R1, R3, R5)

**Problem:** Two Accepted ADRs say TanStack Router is reference-only; code/test/lint already treat it as engine. (File 02's flagship finding)

**Files:**
- Create: `docs/framework/adr/0024-tanstack-router-engine-reclassification.md`
- Modify: `docs/framework/adr/0005-tanstack-router-reference-only.md` (Status line)
- Modify: `docs/framework/adr/0016-engines-hidden-references-zero-dependency.md` (move TanStack Router entries from References to Engines table)
- Modify: `docs/framework/frontend/01-routing.md` (add runtime-split section)

**Steps:**
- [ ] Write ADR-0024 (MADR format): Status=Accepted; Context=content of `02-routing-architecture-discrepancy.md`; Decision=classify `@tanstack/react-router`+`@tanstack/router-core` as Engines owned by `@kwiva/react`; Consequences=version pin rides `@kwiva/react` releases, `@kwiva/router` keeps independent matcher/codegen for SSR-time/pre-hydration
- [ ] Edit ADR-0005 Status: `Accepted (zero-dependency clause superseded by ADR-0024; file-based routing, typed params, and @kwiva/router-owns-authoring decisions remain in force)`
- [ ] Edit ADR-0016: move `tanstack router → @kwiva/router ergonomics (ADR-0005)` from References table to Engines table, updating description to `tanstack router → @kwiva/react (ADR-0024)`
- [ ] Read `packages/react/src/router.ts` and `packages/react/src/ssr-handler.ts` closely to accurately write the runtime-split section in `01-routing.md`: which of `@kwiva/router`'s exports are exercised by `@kwiva/react` at SSR-time vs which TanStack Router owns at runtime
- [ ] Commit: `docs(adr): reclassify TanStack Router as an engine (ADR-0024)`

**Depends on:** None · **Unblocks:** R6

---

### R5 — Fix Example App Hygiene

**Risk:** Very Low · **Parallel-safe:** Yes (with R1, R3, R4)

**Files:**
- Modify: `examples/01-todo-app/src/ui/pages/index.tsx` — remove `console.log("data", data)`
- Modify: `examples/01-todo-app/package.json` — address `@tanstack/react-query` dependency (see conditional logic)

**Steps:**
- [ ] Remove the `console.log` line from `TodosPage`
- [ ] For `@tanstack/react-query` dependency: if R7 has landed and wraps the QueryClient type, temporarily remove the dep and run `tsc` — if it still typechecks, delete it. If R7 hasn't landed, leave it but document why in a README note.
- [ ] Run example app smoke test: `examples/01-todo-app/smoke.sh` and `tests/todos.test.ts`
- [ ] Commit: `fix(examples): remove debug log; document @tanstack/react-query dependency status`

**Depends on:** None (R7 is conditional) · **Unblocks:** None

---

### R6 — Add ADR Docs-Drift Guard Test

**Risk:** Very Low · **After:** R4

**Problem:** Nothing prevents reintroducing the "TanStack Router is zero-dependency" claim.

**Files:**
- Create: `test/functionality/adr-docs-drift.test.ts`

**Steps:**
- [ ] Write test asserting `docs/framework/adr/0005-*.md` and `docs/framework/adr/0016-*.md` do not contain "zero dependency" within 2 lines of "tanstack" (case-insensitive line-window check)
- [ ] Run against post-R4 tree — confirm passes
- [ ] Commit: `test(docs): guard against reintroducing TanStack zero-dependency claim`

**Depends on:** R4 · **Unblocks:** None (regression guard)

---

## PHASE 2 — defineX Gaps in Mature Packages (R7–R11)

**Goal:** fill the three blocking gaps (F-DX-02, F-DX-03) in packages that already have everything else.

### R7 — Audit and Fix @kwiva/react QueryClient Type Leak

**Risk:** Medium · **Parallel-safe:** Yes (with R8, R9)

**Problem:** `@kwiva/react` likely leaks `QueryClient`/`UseQueryResult` types through public API (same class as F-PKG-06). The example app needs `@tanstack/react-query` as a direct dep purely for type resolution.

**Files:**
- Modify: `packages/react/src/hooks.ts` (or wherever `createQueryClient` lives)

**Steps:**
- [ ] `grep -n "createQueryClient" packages/react/src/*.ts` to locate
- [ ] Run `tsc --emitDeclarationOnly` on `@kwiva/react` → inspect `.d.ts` for raw `@tanstack/react-query` types
- [ ] For each leaked type: either stop exporting from `index.ts` (keep internal) or wrap in Kwiva-owned type
- [ ] Remove `@tanstack/react-query` from example app's `package.json` (scratch branch) and run `tsc` — confirm type resolution still works
- [ ] Commit: `fix(react): stop leaking @tanstack/react-query types from public API`

**Depends on:** None · **Unblocks:** R11, R5 (conditional)

---

### R8 — Implement defineTask in @kwiva/http

**Risk:** Medium · **Parallel-safe:** Yes (with R7, R9)

**Problem:** `defineTask` missing from framework's most mature package. CLI's `make:task` already scaffolds toward it. (F-DX-03)

**Files:**
- Create: `packages/http/src/task/define-task.ts`
- Modify: `packages/http/src/index.ts` (export defineTask)
- Modify: `packages/cli/src/templates.ts` (taskTemplate → `defineTask(...)` call)
- Create: `packages/http/src/task/define-task.test.ts`

**Interfaces:**
- `defineTask(options: TaskOptions): Task`
- `TaskOptions`: `name: string`, `handler: (ctx: RequestContext) => Promise<void>`, `schedule` (confirm against `defineApp`'s options shape)

**Steps:**
- [ ] Read `packages/http/src/define-app.ts` fully to confirm how it composes controllers/middleware → defineTask should follow identical registration shape
- [ ] TDD: write failing test asserting `defineTask({ name: "cleanup", handler: async () => {} })` returns expected shape
- [ ] Run test → confirm "defineTask is not defined" failure
- [ ] Implement `defineTask` following `defineMiddleware`'s file structure
- [ ] Run test → confirm pass
- [ ] Export from `packages/http/src/index.ts`
- [ ] Update `taskTemplate` in `packages/cli/src/templates.ts`
- [ ] Update `make-generators.test.ts` for new template shape
- [ ] Commit: `feat(http): implement defineTask; update make:task generator`

**Depends on:** None · **Unblocks:** R10

---

### R9 — Implement definePolicy/defineGate in @kwiva/http

**Risk:** Medium · **Parallel-safe:** Yes (with R7, R8)

**Problem:** `definePolicy`/`defineGate` missing. ADR-0019 assigns them to `@kwiva/core` but they need `RequestContext` — belong in `@kwiva/http`. (F-DX-02)

**Files:**
- Create: `packages/http/src/policy/define-policy.ts`
- Modify: `packages/http/src/index.ts` (export definePolicy/defineGate)
- Create: `packages/http/src/policy/define-policy.test.ts`

**Interfaces:**
- `definePolicy(options: { name: string; check: (ctx: RequestContext) => boolean | Promise<boolean> }): Policy`
- `defineGate` — composable-multiple-policies variant (re-read ADR-0019 for the exact split between single-check vs composed-check)

**Steps:**
- [ ] TDD: write failing test
- [ ] Confirm failure
- [ ] Implement following `defineMiddleware` pattern
- [ ] Confirm pass
- [ ] Export from index.ts
- [ ] Update `policyTemplate` in `packages/cli/src/templates.ts` to use `definePolicy(...)`
- [ ] Commit: `feat(http): implement definePolicy/defineGate; update make:policy generator`

**Depends on:** None · **Unblocks:** R10

---

### R10 — Prototype defineModule via defineApp Extension

**Risk:** Medium-High · **After:** R8

**Problem:** `defineModule`/`definePlugin` need a registration mechanism. Recommend prototyping option (a): extend `defineApp` with `modules: [...]` option. (Open architecture decision §6 from target architecture)

**Files:**
- Modify: `packages/http/src/define-app.ts` (add optional `modules` field — already exists as `modules?: unknown[]`)
- Create: `packages/http/src/module/define-module.ts`
- Create: `packages/http/src/module/define-module.test.ts`

**Steps:**
- [ ] This is explicitly a **prototype** — deliverable is a working `defineModule` that registers a controller + model through `defineApp`'s existing composition
- [ ] TDD: write failing test — module bundles one `defineModel` + one `defineController`, registered via `defineApp({ modules: [myModule] })`, assert both reachable
- [ ] Implement minimal `defineModule` satisfying the test
- [ ] Resist adding job/event/CLI-command registration — that's a larger ADR expansion
- [ ] Write ADR-0025 (next available) documenting the mechanism
- [ ] Commit: `feat(http): prototype defineModule via defineApp's modules option`

**Depends on:** R8 · **Unblocks:** None (prototype)

---

### R11 — Write definex-parity.test.ts

**Risk:** Medium · **After:** R7, R8, R9, R10

**Problem:** Nothing enforces that every ADR-0019 row has a real export + `make:*` generator. (F-DX-07)

**Files:**
- Create: `test/functionality/definex-parity.test.ts`

**Steps:**
- [ ] Parse ADR-0019's markdown table directly from `docs/framework/adr/0019-definex-convention.md` (single source of truth)
- [ ] For each row: assert factory exported from named package's `index.ts`
- [ ] Assert matching `make:<name>` registration in `packages/cli/src/commands/make.ts` — unless row is for a stub package (detected by `export {}` in that package's index.ts)
- [ ] Test should fail on current tree for pre-Phase-2 gaps (F-DX-02, F-DX-03)
- [ ] After R7-R10 land: confirm test passes
- [ ] Commit: `test(functionality): assert definex parity against ADR-0019 table`

**Depends on:** R7, R8, R9, R10 · **Unblocks:** None (verification)

---

## PHASE 3 — Stub Package Groundwork (R12–R14)

**Goal:** put groundwork in place for events/queue/services/mcp/studio implementation without re-litigating decisions.

### R12 — Write Queue/Event-Bus Engine ADR

**Risk:** N/A (documentation/decision) · **Importance:** Highest in Phase 3

**Problem:** No ADR names a backing engine for `@kwiva/queue` or `@kwiva/events`.

**Files:**
- Create: `docs/framework/adr/00XX-queue-event-engine-choice.md`

**Steps:**
- [ ] Research at least 2 candidate engines against Kwiva constraints (Bun-native preferred per `bun:sqlite` precedent; must support at-least-once delivery for outbox pattern)
- [ ] Write ADR in MADR format with genuine Considered Options section
- [ ] Do NOT pre-select the engine — this needs its own ADR process
- [ ] Get a second reviewer who was not involved in writing it
- [ ] Commit: `docs(adr): evaluate queue/event-bus engine choice`

**Depends on:** None · **Unblocks:** R12's outcome drives future events/queue implementation

---

### R13 — Mark CLI Generators as Tracked-Temporary

**Risk:** Very Low · **Parallel with Phase 2**

**Problem:** 3 CLI generators (policy, event, service) bypass `defineX` with no tracking.

**Files:**
- Modify: `packages/cli/src/templates.ts` — add `// TEMPORARY: scaffolds plain object until defineEvent ships` comments above `policyTemplate`, `eventTemplate`, `serviceTemplate`
- Modify: `AGENTS.md` — add tracking entries

**Steps:**
- [ ] Add temporary comments above the 3 template functions (per coding standard Rule 8)
- [ ] Add matching lines to AGENTS.md under batch-tracking section
- [ ] Commit: `docs(cli): mark defineX-bypassing generators as tracked-temporary`

**Depends on:** None · **Unblocks:** None

---

### R14 — Correct AGENTS.md Stale no-engine-imports Note

**Risk:** Very Low · **Parallel with Phase 2**

**Problem:** AGENTS.md says `no-engine-imports` is "enforced later by oxlint (B013, ADR-0013)" but it's already implemented in `packages/cli/src/lint-rules.ts`.

**Files:**
- Modify: `AGENTS.md`

**Steps:**
- [ ] Change the line to state the check is already implemented in `packages/cli/src/lint-rules.ts`'s `noEngineImports` function, with B013/ADR-0013 noted as the origin
- [ ] Commit: `docs: correct stale no-engine-imports status in AGENTS.md`

**Depends on:** None · **Unblocks:** None

---

## PHASE 4 — Cross-Cutting Audits (R15–R18)

**Goal:** resolve the four Unverified items from file 04 rather than asserting without checking.

### R15 — @kwiva/http Adapter Engine-Leak Audit

**Risk:** Low · **After:** Phase 1

**Problem:** `@kwiva/http`'s three runtime adapters might leak engine types (Unverified from 04 §3).

**Files:** Read (no modification assumed until findings):
- `packages/http/src/adapter/bun.ts`
- `packages/http/src/adapter/web-standard.ts`
- `packages/http/src/adapter/cloudflare-worker.ts`
- `packages/http/src/types.ts`

**Steps:**
- [ ] Apply coding standard Rule 3 checklist to every exported function in `types.ts` and each adapter
- [ ] Produce findings note — replace "Unverified" in 04's §3 table with confirmed answer
- [ ] If leak found: create follow-up R-batch (numbered sequentially after R18)
- [ ] If clean: document as confirmed-clean
- [ ] Commit: `docs(audit): confirm http adapter engine-leak status`

**Depends on:** Phase 1 complete · **Unblocks:** None (unless leak found)

---

### R16 — @kwiva/http Adapter Test Coverage

**Risk:** Low · **After:** Phase 1

**Problem:** `web-standard.ts` and `cloudflare-worker.ts` may lack dedicated tests (Unverified from 03).

**Files:** Read:
- Same 3 adapter files + `packages/http/src/*.test.ts`

**Steps:**
- [ ] Confirm whether dedicated tests exist (table-driven shared test file is possible)
- [ ] If genuinely untested: write bite-sized tests (one behavior per test)
- [ ] Commit: `test(http): add adapter-specific test coverage`

**Depends on:** Phase 1 · **Unblocks:** None

---

### R17 — Error-Handling Shape Audit

**Risk:** Low · **After:** Phase 1

**Problem:** Error handling shape not verified across 5 packages (Unverified from 04 §5).

**Files:** Read:
- `packages/config/src/*.ts`
- `packages/auth/src/*.ts`
- `packages/client/src/*.ts`
- `packages/cli/src/*.ts`
- `packages/ui/src/*.ts`

**Steps:**
- [ ] For each package: identify how errors are surfaced (thrown class? result type? hook-based?)
- [ ] Record in 04's §5 table
- [ ] If two legitimate patterns emerge (e.g. data errors = thrown classes; HTTP errors = hook-transformed): document both as intentional (add Rule 11 to coding standard)
- [ ] If genuine inconsistency with no principled reason: create follow-up R-batch
- [ ] Commit: `docs(audit): confirm error-handling shapes across packages`

**Depends on:** Phase 1 · **Unblocks:** R19 (ui split benefits from error findings)

---

### R18 — Data↔HTTP "Row" Naming Trace

**Risk:** Low · **After:** Phase 1

**Problem:** Request/response "row" naming not diffed across data↔http seam (Unverified from 04 §8).

**Files:** Read:
- One concrete route in `examples/01-todo-app` (e.g. `GET /todos`)
- `packages/http/src/` and `packages/data/src/` along the request path
- `docs/framework/07-feature-catalog.md` (re-read routing rows against ADR-0024)

**Steps:**
- [ ] Trace `defineController` → `defineModel` query → JSON response end-to-end
- [ ] Confirm same conceptual "row" named/shaped consistently at every hop
- [ ] Record findings in 04's §8 row
- [ ] Re-read feature catalog's routing rows against R4's ADR-0024 split
- [ ] Commit: `docs(audit): confirm data↔http row naming consistency`

**Depends on:** Phase 1, R4 · **Unblocks:** None

---

## PHASE 5 — @kwiva/ui Restructure (R19)

**Goal:** split `@kwiva/ui` into responsibility-scoped files ahead of `@kwiva/studio`.

### R19 — Split @kwiva/ui into Theme/Provider/DataTable Modules

**Risk:** Low-Medium · **After:** Phase 2 (R7) + Phase 4 (R17)

**Problem:** 2-file flat structure doesn't match growing responsibility. Studio will depend heavily on this package.

**Target structure:**
```
packages/ui/src/
  index.ts                         # barrel only
  theme/
    configure-theme.ts             # renamed from defineTheme (Rule 6)
    defaults.ts
  provider/
    kwiva-provider.tsx             # Mantine provider + color-scheme init
  data-table/
    data-table.tsx                 # TanStack Table v9 wrapper
```

**Files:**
- Create: `packages/ui/src/theme/configure-theme.ts`
- Create: `packages/ui/src/theme/defaults.ts`
- Create: `packages/ui/src/provider/kwiva-provider.tsx`
- Create: `packages/ui/src/data-table/data-table.tsx`
- Modify: `packages/ui/src/index.ts` (becomes pure re-export barrel)

**Steps:**
- [ ] Write characterization test exercising current `index.ts` end-to-end (provider render + defineTheme call + DataTable render) — must pass BEFORE any file moves
- [ ] Move theme-related code into `theme/`
- [ ] Move Mantine provider + color-scheme init into `provider/`
- [ ] Move DataTable implementation into `data-table/`
- [ ] Rewrite `index.ts` as barrel re-exports
- [ ] Re-run characterization test — must still pass unchanged
- [ ] Update 04's §6 row from "⚠️ flat despite growing responsibility" to "✅ split ahead of Studio"
- [ ] Commit: `refactor(ui): split into theme/provider/data-table modules ahead of Studio`

**Depends on:** R7 (type leak fix), R17 (error findings) · **Unblocks:** @kwiva/studio implementation

---

## VERIFICATION GATES

### Phase 1 gate (after R1–R6)
```bash
bun install
bun run check                                 # 0 errors
bun test packages/auth packages/react packages/ui packages/testing packages/data
grep -rn "zero dependency" docs/framework/adr/0005-*.md docs/framework/adr/0016-*.md  # no output
tsc --emitDeclarationOnly -p packages/data    # no drizzle-orm types in d.ts
```

### Phase 2 gate (after R7–R11)
```bash
bun run check
bun test packages/react packages/http
tsc --emitDeclarationOnly -p packages/react   # no raw @tanstack types
cd examples/01-todo-app && bun install --dry-run --frozen-lockfile
bun test test/functionality/definex-parity.test.ts
```

### Phase 3 gate (after R12–R14)
Review gate, not command gate:
- R11's ADR needs a real second reviewer
- R12/R13 need diff review confirming AGENTS.md edits are accurate

### Phase 4 gate (after R15–R18)
```bash
bun test packages/http
```
Each audit batch must replace every "Unverified" cell with confirmed-clean or new finding.

### Phase 5 gate (after R19)
```bash
bun run check -p packages/ui
bun test packages/ui                          # characterization test must pass before AND after split
```

---

## ONGOING VERIFICATION DISCIPLINE

- **Every new defineX factory** gets its parity test assertion automatically via `definex-parity.test.ts`
- **Every new engine-owning package** gets a `no-engine-imports.test.ts` ENGINE_OWNERS entry + Rule 3 self-check
- **Every ADR status change** is a real MADR-format edit with Consequences section
