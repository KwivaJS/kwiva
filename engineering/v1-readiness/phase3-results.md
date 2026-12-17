# Phase 3 evidence — API and DX coherence (2026-12-07)

## Scope

R-08 DI contract, R-09 API standard + generated reference, R-10 runnable
scaffold + doc reconciliation, R-11 testing utilities (remainder).

## Decisions

- ADR-0138 — dependency injection is boot singletons + per-request resolvers;
  no reflective container. Named factory overrides at `createKernel`, instance
  overrides via `withApp`/`bootAppFromRoot`, call-time `loadService` for cycles.
- ADR-0139 — factory admission test (amends ADR-0009), generated export index
  plus curated factory table, non-empty structural unit seams, `QueryValues`,
  `ctx.html`, and the no-`ctx.services` rule.
- ADR registry next unallocated number: ADR-0140.

## Deliverables

| Item                             | Evidence                                                                                                                                                                                            |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DI doc + ADR                     | `docs/framework/dependency-injection.md`, `adr/ADR-0138-…`                                                                                                                                          |
| Boot override + resolver applied | `core/src/app/kernel.test.ts`, `http/src/pipeline/lifecycle.test.ts`, `testing/src/boot/boot-app-root.test.ts` (the shared seam now forwards `appCtx.resolve` to `bootApp`)                         |
| Generated API reference          | `docs/framework/api-reference.md`, `scripts/api-reference.ts`, `test/functionality/api-reference.test.ts`, `bun run api:reference:check`                                                            |
| Typed seams                      | `core/src/app/unit-seams.test.ts` (`@ts-expect-error` primitives), `define-app.ts`                                                                                                                  |
| Query contract                   | `core/src/context/context.ts`, `http/src/pipeline/context.ts`, `http/src/server/query-values.test.ts` — repeated keys currently collapse to the last value in Elysia 2 beta; the type admits arrays |
| `ctx.html`                       | `http/src/pipeline/context.ts`, `context.test.ts`, `11-server.md`                                                                                                                                   |
| Runnable scaffold                | `cli/src/commands/scaffold-files.ts`, `createCommand`, `cli/src/server/serve.ts` (`startApp`), `cli/src/commands/scaffold.test.ts`, `cli/src/server/serve.test.ts`                                  |
| Packed scaffold gate             | `scripts/verify-scaffold.ts`, `bun run verify:scaffold`, `.github/workflows/ci.yml` release-probe job                                                                                               |
| Global `-h`                      | `cli/src/application/flags.ts`, `application.test.ts`                                                                                                                                               |
| Generator drift                  | 19 kinds + `make:crud`; generated tests import the construct (`cli/src/make/run.ts`, `make.test.ts`)                                                                                                |
| Testing utilities                | `withApp` `nesting: "reuse"`, exported `createHttpHelpers`, example tests adopt verb helpers                                                                                                        |

## Gates

- `bun run typecheck` — green.
- `bun run lint` — green.
- `bun test packages/http packages/core packages/cli packages/testing --path-ignore-patterns="archive"` — green.
- `bun test test/functionality/ --path-ignore-patterns="archive"` — green on the
  committed tree; the uncommitted R4 tree adds un-snapshotted exports
  (`workflows`, new data symbols) that belong to that track.
- `bun run verify:pack` — green (Phase 1 evidence).
- `bun run verify:scaffold` — green: packs all `@kwivajs/*`, installs the packed
  CLI, runs `kwiva -h` and `kwiva new demo`, installs the app from tarballs,
  typechecks, passes its first test, and serves `GET /` from both `kwiva dev`
  and `bootstrap/server.ts`.

No benchmark re-run: no hot-path change. The query type and `ctx.html` are
type-level/additive, and `ctx.html` only runs when a handler calls it.

## Commit boundary

1. `docs(adr): define DI contract with boot overrides and resolvers`
2. `feat(core,http): typed unit seams, query values, and ctx.html`
3. `docs(framework): publish API standard and generated reference`
4. `feat(testing): reusable nesting and in-process HTTP helpers`
5. `feat(cli): runnable scaffold, startApp, -h and generated smoke tests`
6. `test(release): verify a packed scaffold boots and tests`
7. `docs(readiness): record Phase 3 evidence and changeset`
