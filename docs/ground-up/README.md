# Kwiva Ground-Up Architectural Analysis

> An independent, evidence-based reconsideration of the Kwiva framework:
> what it is today, what it should become, and how to get there.
>
> This docset is deliberately **independent**. It does not depend on
> `docs/framework/`, `engineering/v1-readiness/`, or `docs/r1-r2-r3.md`.
> Where it reaches a different conclusion, that is intentional.

## Method and evidence legend

Every significant claim is tagged with one of:

| Tag                | Meaning                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------- |
| **Verified**       | Checked directly in this repository: source, manifest, git state, or a command run locally. |
| **Measured**       | Produced by the local benchmark harness (`docs/ground-up/06-performance/`).                 |
| **External**       | From official documentation or published framework material; version recorded.              |
| **Analysis**       | Our inference or design judgement, not a claim about someone's implementation.              |
| **Recommendation** | A proposed decision for Kwiva.                                                              |
| **Assumption**     | Believed true but not verified; must be checked before it drives work.                      |
| **Open question**  | A decision that cannot be made with available evidence.                                     |

## Repository baseline (Verified, 2026-12-10)

- 18 packages under `packages/`, 1,365 TS/TSX files, ~91,457 lines.
- Bun 1.4.0, TypeScript 6.0.3 at the root, strict + `noUncheckedIndexedAccess`.
- `@kwivajs/http` depends on Elysia 2.0.0-rc.7; `@kwivajs/data` on Kysely 0.29 and
  PGlite 0.6; `@kwivajs/auth` on Better Auth 1.7.30; `@kwivajs/client` on Eden 2 rc.
- Working tree is dirty (172 modified, 124 deleted, 102 untracked files), so all
  analysis is against the working tree, not `HEAD`.

## Structure

```
docs/ground-up/
  01-current-state/          What the working tree actually does, with file:line evidence
  02-research/               Independent study of Laravel, NestJS, Hono, Elysia, AdonisJS, Nitro
  03-greenfield-architecture/ The framework designed from first principles
  04-public-api/             Developer-facing API and TypeScript inference strategy
  05-infrastructure/         ORM, database, validation, auth, cache, events, storage, testing
  06-performance/            Measured baselines, budgets, and bottleneck analysis
  07-greenfield-blueprint/   Repository/package/engine blueprint and implementation sequence
  08-current-vs-greenfield/  Per-subsystem decisions: retain/refactor/redesign/replace/remove/defer
  09-v1-readiness/           Scope, scorecard, roadmap, release criteria
  10-decisions/              Decisions, trade-offs, risks, open questions
```

## Reading order

1. `01-current-state/` for the evidence.
2. `03-greenfield-architecture/` for the independent design.
3. `08-current-vs-greenfield/` for the verdict per subsystem.
4. `09-v1-readiness/` and `10-decisions/` for what to do next.

## Status

This docset is written incrementally as the analysis proceeds. Sections marked
_(pending)_ are not yet complete. Numbers produced by the local benchmark
harness are environment-limited and labelled as such.
