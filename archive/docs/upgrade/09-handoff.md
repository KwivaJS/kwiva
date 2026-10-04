# Handoff

## What was done

A direct, evidence-based review of the `kwivajs` repository as it actually
exists (17 packages, ~20.5k lines, 23 ADRs, 1 example app) — not a review
of the specification alone. Every finding in this bundle cites a real file
and, in most cases, a line number; nothing here is a generic "best
practices" list retrofitted onto the codebase.

Files in this bundle, in intended reading order:

1. `00-README.md` — index and scope note
2. `01-defineX-convention-audit.md` — all 18 ADR-0019 constructs checked
   against actual exports; 7 clean matches, 7 real gaps/misplacements, 4
   undocumented extras
3. `02-routing-architecture-discrepancy.md` — the flagship finding: two
   Accepted ADRs (0005, 0016) say TanStack Router is a zero-dependency
   reference; the code, the test suite's `ENGINE_OWNERS` map, and the CLI's
   own lint gate all already treat it as a real, hidden engine
4. `03-package-by-package-review.md` — all 17 packages reviewed, with the
   mechanically-verified dependency-declaration audit (6 confirmed unused
   dependencies across 4 packages) as the headline table
5. `04-cross-package-consistency-matrix.md` — 7 conventions checked side by
   side across every package, plus 2 explicitly-labeled Unverified
   dimensions rather than false confidence
6. `05-kwiva-engineering-coding-standard.md` — 10 rules, each derived from
   an existing best-practice package in the tree, each with a cited
   violation to fix
7. `06-target-architecture.md` — the corrected dependency graph, the final
   `defineX` placement table, the corrected Engines/References split, and
   3 explicitly-flagged open architecture decisions this review does not
   resolve
8. `07-refactoring-roadmap.md` — 18 batches (R1–R18) across 5 phases, each
   with exact files, interfaces, and steps, following the `writing-plans`
   skill's no-placeholders discipline
9. `08-testing-and-verification-strategy.md` — what current tests actually
   protect vs. what they miss, the new tests the roadmap adds, and a
   command-level verification gate per phase

## What was explicitly verified vs. what remains open

**Verified (read the actual source, ran greps against it, cross-referenced
against ADRs and tests):**
- Every package's declared dependencies vs. actual imports (all 12
  implemented packages)
- Every `defineX`/`makeX` export in the tree, recursively, against
  ADR-0019's table
- The routing engine discrepancy, at the import-statement level, in both
  directions (`@kwiva/router`'s independence and `@kwiva/react`'s TanStack
  imports)
- The `buildTable()` engine leak, at the function-signature level
- The CLI's `make:*` generator templates vs. the `defineX` convention
- The example app's source imports and manifest
- The stub packages' emptiness and their declared (not yet exercised)
  dependency shapes

**Explicitly left Unverified, not asserted (per the review's own
epistemic-honesty requirement):**
- Whether `@kwiva/http`'s three runtime adapters leak engine types (Roadmap
  R14) — flagged as the most likely place to find one, given the package's
  size and lowest test-to-source ratio, but not confirmed
- Whether `@kwiva/http`'s `web-standard.ts`/`cloudflare-worker.ts` adapters
  have dedicated test coverage (R15)
- The error-handling shape in `config`, `auth`, `client`, `cli`, `ui` (R16)
- Whether "row" naming is consistent across the `data`↔`http` boundary at
  the level of one traced request (R17)
- Root `.moon/` workspace configuration — absent from the zip snapshot
  extracted for this review, but this could be a zip-export artifact
  (dotfiles are commonly excluded by naive export scripts) rather than a
  genuine repository gap; **this needs to be checked against the real git
  repository, not re-asserted from this zip.**

## Immediate next steps, in order

1. **Confirm the `.moon/` question against the real repository** before
   doing anything else in this list — it's a five-minute check that
   determines whether "moon orchestration isn't configured" needs to be
   added to Phase 1 as an actual finding, or dropped entirely as a zip
   artifact.
2. **Run Phase 1 (R1–R6)** — all mechanical, all low-risk, clears the
   easy debt fast.
3. **Get a second reviewer on R11** (the queue/event engine ADR) before
   any `events`/`queue` implementation work starts — this is a genuine
   open decision, not something this review or a single author should
   settle unilaterally.
4. **Budget real design-review time for R7, R8, R9, R10** — these are the
   four batches in the roadmap that involve an actual interface decision,
   not just a mechanical fix, and are flagged Medium/Medium-high risk for
   exactly that reason.
5. **Re-run this review's dependency-declaration audit** (the grep
   methodology in `03-package-by-package-review.md`'s headline table) after
   Phase 2 lands, since new `defineX` implementations (`defineTask`,
   `definePolicy`) will add new files and potentially new cross-package
   imports that should be checked against the same discipline from day one.

## What I'd want to know if I were picking this up cold

- The routing finding (file 02) is the one piece of this bundle that
  changes how a new contributor should read the existing ADRs — anyone
  onboarding onto `@kwiva/react` or `@kwiva/router` should read ADR-0024
  (once written, per R4) before ADR-0005, since ADR-0005 alone is now
  actively misleading about what the code does.
- The dependency-declaration findings (F-PKG-01, six instances) are boring
  but real — they're the kind of thing that's easy to dismiss as
  "just clean up the manifest," but the fact that six of them accumulated
  with zero test coverage catching any of them is itself the more important
  finding (R2's new test) than any single instance.
- `@kwiva/client` and `@kwiva/core` are the two packages worth reading
  first if you want to see this codebase at its best — everything in the
  coding standard (file 05) that's stated as "here's how it should be
  done" is describing something one of those two packages already does.

## Offer

This bundle covers Deliverables A–G from the original review brief in
practice (executive assessment folded into files 03 and 07; findings
register folded into files 01–04 as per-finding IDs rather than a
standalone list). Not yet produced, and available on request:

- A standalone, single-page executive summary (for a stakeholder who won't
  read all 9 files)
- A single consolidated findings register (all `F-*` IDs from files 01–04,
  pulled into one sortable table by severity/package/confidence)
- A changelog/release-notes template for tracking the roadmap's batches as
  they land (Deliverable J from the original brief)
- Execution of Phase 1 itself — the six mechanical dependency fixes, the
  `buildTable` leak fix, and the ADR-0024 write-up are all well-specified
  enough in file 07 to implement directly in this session if wanted, rather
  than handed off as a plan for someone else to execute
