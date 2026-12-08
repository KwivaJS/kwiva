# Phase 4/5 evidence — release polish and v1 gate (2026-12-08)

## Phase 4

| Item                  | Deliverable                                                                                                                                                                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R-12 ORM scope freeze | `docs/framework/10-database.md` §"v1 ORM scope (frozen)" lists in-scope capabilities and intentional limitations; rule-7 FROZEN markers on `packages/core/src/model/{definition,fields,hooks,options}.ts`; no new ORM feature without an ADR amendment                         |
| R-13 deployment       | `docs/framework/deployment.md` (Bun + proxy topology, env/secret rules, proxy trust, build output, `/health`, SIGTERM drain, production checklist); `examples/helpdesk-app/src/app/http/controllers/health.ts` and SIGTERM handler in `bootstrap/server.ts`; health smoke test |
| R-14 benchmark        | Harness promoted from `engineering/v1-readiness/bench/` to root `bench/` (git mv), `bun run bench` script, path fixes in `app.ts`/`run.ts`, documented machine requirements and Phase 2 five-run results in `23-performance-benchmark-plan.md`, no parity claim in root README |

## Phase 5 (release gate)

| Check                            | Evidence                                                                                                                                                                |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scorecard has zero Blockers      | `22-v1-readiness-scorecard.md`: 33 Ready / 4 Needs work / 0 Blocker / 0 Missing; verdict "ready for v1.0"                                                               |
| Changesets staged per package    | `v1-packaging.md`, `v1-phase1.md`, `v1-phase2.md`, `v1-phase3.md` parse with `bunx changeset status`                                                                    |
| Version jump decision documented | Ratified coordinated `1.0.0` for framework packages in `20-breaking-api-recommendations.md`; adapters remain 0.x                                                        |
| Migration guide from 0.x         | `docs/framework/migration-guide.md` with a 9-section upgrade checklist; linked from docset index and root README                                                        |
| Deferred scope published         | `21-deferred-features.md` linked from `docs/framework/README.md` release-planning section                                                                               |
| Benchmark numbers recorded       | `bench/results*.json`, `phase0-baseline.md`, `phase2-results.md`, `23-performance-benchmark-plan.md` with Bun/platform/version/ranges; Kwiva-only, no unsupported claim |

## Gates

- `bun run ci` — all stages green (typecheck, lint, unit, examples, build,
  functionality).
- `bun run verify:pack` — packed CLI installs and runs.
- `bun run verify:scaffold` — fresh app installs from tarballs, typechecks,
  tests, and serves `GET /` through `kwiva dev` and `bootstrap/server.ts`.
- `bun run bench` — single short probe after the harness move; full five-run
  artifacts remain in `bench/phase2-*.json`.

## Remaining 1.x work (not v1 blockers)

Bun compiled-path integration, documented production resource limits,
proxy/cookie security review, and the Elysia beta pin (ADR-0136). M12
Studio/ui-kit, cloud/CMS/AI specs and adapter promotion stay deferred under
[21](21-deferred-features.md).
