# Kwiva Codebase Review & Refactoring Plan

This bundle is grounded in a direct, multi-pass read of the actual `kwivajs`
repository (17 `@kwiva/*` packages, ~20.5k lines of source, 23 ADRs, 1 example
app), not the specification alone. Every finding below cites a real file and,
where useful, a line number. Claims that could not be directly verified from
the zip snapshot (e.g. root `.moon/` workspace config, which zip export may
have stripped) are labelled **Unverified** rather than asserted as fact.

Skills applied: `codebase-design` (deep-module / seam vocabulary for the
package reviews and target architecture), `code-review` (Fowler smell
baseline for the findings and consistency matrix), `architecture-decision-
records` (ADR lifecycle — Accepted → Superseded — for the routing
recommendation), `writing-plans` (task structure, "no placeholders" rule,
file-by-file specificity for the refactoring roadmap), `documentation-and-
adrs`, `monorepo-management`, and `typescript-advanced-types` where relevant
to specific findings.

## Reading order

1. **[01-defineX-convention-audit.md](./01-defineX-convention-audit.md)** —
   every `defineX`/`makeX` factory in the codebase, matched against
   ADR-0019's table, with gaps and misplacements identified.
2. **[02-routing-architecture-discrepancy.md](./02-routing-architecture-discrepancy.md)**
   — the flagship documentation-vs-implementation conflict: two accepted
   ADRs say the router is a zero-dependency reimplementation; the code ships
   a second, real TanStack Router engine alongside it.
3. **[03-package-by-package-review.md](./03-package-by-package-review.md)**
   — all 17 packages, health-rated, with dependency-graph findings
   (including 6 confirmed phantom/unused declared dependencies).
4. **[04-cross-package-consistency-matrix.md](./04-cross-package-consistency-matrix.md)**
   — naming, factories, errors, options objects, lifecycle, tests, exports,
   compared package-to-package.
5. **[05-kwiva-engineering-coding-standard.md](./05-kwiva-engineering-coding-standard.md)**
   — the canonical standard, derived from what the *best* existing packages
   already do, not invented from scratch.
6. **[06-target-architecture.md](./06-target-architecture.md)** — the
   architecture after remediation: package responsibilities, dependency
   direction, seams, engines vs. references, defineX placement.
7. **[07-refactoring-roadmap.md](./07-refactoring-roadmap.md)** — phased,
   batch-numbered (continuing the repo's own `B0xx` convention), with files,
   risk, and verification per phase.
8. **[08-testing-and-verification-strategy.md](./08-testing-and-verification-strategy.md)**
   — what the current tests actually protect, what they miss, and the
   verification gates each roadmap phase must pass before being called done.
9. **[09-handoff.md](./09-handoff.md)** — completed work (this review),
   outstanding work, risks, open questions, next steps.

## What this bundle is not

This is a **research, review, and planning deliverable** — Deliverables A–G
from the review brief, in effect (executive assessment, findings, package
review, consistency matrix, coding standard, target architecture, roadmap).
It does not itself modify `kwivajs/`. Section 7 (roadmap) and the `writing-
plans`-style task breakdowns inside it are written so that implementation
(Deliverables H–J: code changes, tests, changelog) can proceed directly from
them, phase by phase, with verification gates in between — the same
"research → plan → execute → verify" sequence the review brief mandates.

## Scope note on the earlier proposal

An earlier message in this conversation sketched a wider 18-file bundle,
including a standalone executive assessment, a full findings register, a
dependency-graph-analysis file, and a changelog/release template. This
delivery covers the 9 files explicitly requested. The executive assessment's
content is folded into the top of 03 (package review) and the open of 07
(roadmap); the full findings register is folded into 01, 02, and 03 as
per-finding entries with IDs and severities rather than a separate list. Say
the word and I'll split those out or add the changelog template next.
