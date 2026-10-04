# Testing & Verification Strategy

This has two parts: what the *existing* test suite actually protects today
(so nobody assumes coverage that isn't real), and the verification gates
each roadmap batch (07) must clear before being called done — built on the
`verification-before-completion` skill's Iron Law: **no completion claim
without fresh verification evidence, run in the same session as the
claim.** "Should pass" and "the fix is straightforward" are not evidence.

## Part 1 — What the existing tests actually protect

| Test | What it verifies | What it does NOT verify |
|---|---|---|
| `test/functionality/graph.test.ts` | Every declared `@kwiva/*` dependency resolves to a real workspace package; the resulting graph is acyclic | Whether declared dependencies are actually used (F-PKG-01's 6 violations exist *despite* this test passing) |
| `test/functionality/no-engine-imports.test.ts` | App-facing engine modules (`ENGINE_MODULES`) aren't imported from generated app code; internal engine ownership (`ENGINE_OWNERS`) is respected at the package level | Whether a package's own *public return types* leak an engine type even when the import itself is "owned" correctly (this is exactly how F-PKG-06 and the `@kwiva/react` leak both slipped through — the import is legitimately inside the owning package, only the type re-export is the problem) |
| `packages/cli/src/lint-rules.ts`'s `defineXFileConventions` | File-level `defineX` conventions (one factory per file, discovery-based registration, naming) | Whether a `defineX` construct named in ADR-0019's table actually exists anywhere, or whether it has a matching `make:*` generator (F-DX-07) |
| Per-package `*.test.ts` files | Behavior of the specific module under test | Cross-package contracts (nothing currently tests that `@kwiva/data`'s `Row` shape and `@kwiva/http`'s response-serialization path agree on field naming — F-CON-07) |
| `examples/01-todo-app/tests/todos.test.ts` + `smoke.sh` | The one real end-to-end proof that a generated app boots and serves a request | Only one route, one model, one page — not a broad regression net for framework changes elsewhere |

**The pattern across every gap above:** the existing tests check *shape*
and *ownership* (does the graph resolve, is the import in the right
package) but not *leakage through inference* (does the *type* that
survives past the owning package's boundary still count as hidden) or
*completeness against a spec* (does every row in ADR-0019's table have a
real implementation). Both gap categories are closable with the new tests
Phase 1/2/4 of the roadmap add — they are not fundamentally different kinds
of testing, just a different question asked of the same tooling
(`tsc --emitDeclarationOnly` for leakage; a table-driven test reading
`0019-definex-convention.md`'s own table for completeness).

## Part 2 — New tests the roadmap introduces (traceability)

| New test | Introduced in | Closes |
|---|---|---|
| Dependency-graph completeness (declared == used) | R2 | F-PKG-01 recurrence |
| `adr-docs-drift.test.ts` | R6 | The specific ADR-0005/0016 contradiction recurring |
| `define-task.test.ts` | R8 | New feature, TDD |
| `define-policy.test.ts` | R9 | New feature, TDD |
| `define-module.test.ts` | R10 | New feature (prototype), TDD |
| `definex-parity.test.ts` (proposed, not yet a numbered batch — add to Phase 2 once R8–R10 land, since it should assert against the *post*-Phase-2 table, not the pre-Phase-2 one) | Phase 2 (final step) | F-DX-07 — every ADR-0019 row has a real export and a `make:*` generator |
| `@kwiva/ui` characterization test | R18, step 1 | Regression safety for the file split |

### `definex-parity.test.ts` — specification

This test doesn't exist yet; it's specified here precisely enough to write
without further design work, per the `writing-plans` skill's "no
placeholders" rule:

1. Maintain a machine-readable copy of ADR-0019's table — either (a) parse
   the markdown table directly out of
   `docs/framework/adr/0019-definex-convention.md` with a small markdown-
   table parser, so the ADR file itself stays the single source of truth
   and the test can never silently drift from it, or (b) maintain a
   parallel `docs/framework/adr/0019-definex-table.json` that the ADR's
   prose links to and the test reads directly. Recommend (a) — a second,
   hand-maintained JSON file is exactly the kind of duplicate source of
   truth this whole review exists to catch elsewhere; parsing the real ADR
   table, while slightly more test code, removes the drift risk entirely.
2. For each row, assert:
   - The named factory is exported from the named package's `index.ts`
     (a static check: does `packages/<pkg>/src/index.ts`'s export list,
     read via the TypeScript compiler API or a simple export-statement
     grep, include the factory name?).
   - `packages/cli/src/commands/make.ts` has a corresponding `make:<name>`
     registration, UNLESS the row is explicitly marked in the ADR as a
     stub-package construct not yet due (cross-reference against a small
     allowlist of package names still in stub state — read this from
     `packages/<pkg>/src/index.ts`'s "PROPOSED surface" comment marker
     rather than hand-maintaining a second list).
3. This test is expected to fail on the current tree for exactly the rows
   file 01 already identified as gaps (F-DX-02, F-DX-03, plus the 5
   stub-package rows, which should be asserted as *expected* failures via
   the stub-detection in step 2, not silently skipped) — writing this test
   is itself part of Phase 2's verification, not a separate concern.

## Part 3 — Verification gates per roadmap phase

Each gate below is a concrete command plus an expected outcome — per the
Iron Law, a batch is not "done" until the command has actually been run in
the same working session as the completion claim, with output read, not
assumed.

### Phase 1 gate (after R1–R6)

```
bun install                                   # lockfile updated for R1's dep removals
bun run check                                 # typecheck: 0 errors across all 17 packages
bun test packages/auth packages/react packages/ui packages/testing packages/data
grep -rn "zero dependency" docs/framework/adr/0005-*.md docs/framework/adr/0016-*.md
                                               # expect: no output (R4/R6 confirmation)
tsc --emitDeclarationOnly -p packages/data    # inspect dist/index.d.ts: no drizzle-orm types
```

Do not report Phase 1 complete unless every line above was actually run
and its output actually matches the stated expectation — "the fix looks
right" is not this gate.

### Phase 2 gate (after R7–R10)

```
bun run check
bun test packages/react packages/http
tsc --emitDeclarationOnly -p packages/react   # inspect: no raw @tanstack/react-query types
cd examples/01-todo-app && bun install --dry-run --frozen-lockfile
                                               # confirms whether @tanstack/react-query
                                               # can now be removed (R5, step 2's conditional)
bun test test/functionality/definex-parity.test.ts   # once written, per Part 2 above
```

### Phase 3 gate (after R11–R13)

Phase 3 is mostly documentation/decision work; its gate is a review gate,
not a command gate: R11's ADR needs a real second reviewer who was not
involved in writing it (an ADR that only its author has read is not yet a
decision), and R12/R13 need a diff review confirming the `AGENTS.md` edits
are accurate against the current `packages/cli/src/lint-rules.ts` state at
merge time (not the state described in this review, which may have shifted
if Phase 1/2 batches touched `cli`).

### Phase 4 gate (after R14–R17)

```
bun test packages/http                        # after any fix batches R14/R15 spawn
```

Phase 4's real gate is evidentiary, not just a test run: each of R14–R17's
findings notes (added to `04-cross-package-consistency-matrix.md`) must
replace every "Unverified" cell with either a confirmed-clean result or a
new, filed finding — a Phase 4 batch that closes with "looked fine" and no
updated table cell has not actually completed its job.

### Phase 5 gate (after R18)

```
bun run check -p packages/ui
bun test packages/ui                          # characterization test (step 1) must pass
                                               # both before AND after the file split
```

The characterization test passing *before* the split is itself part of the
gate — if it doesn't exist and pass before any file is moved, the split has
no safety net and should not proceed.

## Part 4 — Ongoing verification discipline (beyond this roadmap)

- **Every new `defineX` factory** gets its parity test assertion
  automatically once `definex-parity.test.ts` reads the ADR table live —
  no new factory should need a bespoke parity test written by hand.
- **Every new engine-owning package** gets a `no-engine-imports.test.ts`
  `ENGINE_OWNERS` entry in the same PR that adds the dependency, and a
  Rule 3 (coding standard) self-check on every new public export before
  merge — this is a review-checklist item, not (yet) an automated check;
  automating the "does this exported function's inferred type leak an
  engine type" check generally (not just for the specific leaks already
  found) is a reasonable future project but is out of scope for this
  roadmap, which fixes the *known* leaks rather than building a general
  leak-detector.
- **Every ADR status change** (Accepted → Superseded, or a clause
  superseded within an otherwise-still-Accepted ADR, as with ADR-0005) is a
  real, reviewed edit with a Consequences section — never a silent table
  update, per the `architecture-decision-records` skill's lifecycle model.
