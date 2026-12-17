# Repository map

> Verified 2026-12-15 against the working tree. Counts exclude `dist/`,
> `node_modules/`, and generated `.tmp-*` / `tmp-bundle-split-*` directories.

## 1. Top level

| Path                  | Responsibility                                                                                                                                                                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/`           | The 18 published `@kwivajs/*` packages (framework, products, tooling).                                                                                                                                                                                          |
| `examples/`           | Five runnable apps: `helpdesk-app`, `panel-app`, `todo-app-m2`, `todo-app-m3`, `todo-app-m4-m7`.                                                                                                                                                                |
| `test/functionality/` | Repository-wide gates: 14 tests (engine seals, package graph, barrel surface, size budget, folder convention, router matcher, SSR pipeline, bundle split, codegen manifest, defineX surface, browser imports, Bun-native usage, API reference, UI-kit gallery). |
| `bench/`              | Benchmark harness (`bun run bench`, `bun run bench:orm`).                                                                                                                                                                                                       |
| `scripts/`            | Workspace orchestration (`workspace.ts`), CI validation (`ci-validate.ts`), API reference, scaffold/pack verification, async performance.                                                                                                                       |
| `docs/`               | Framework specification and engineering documentation.                                                                                                                                                                                                          |
| `engineering/`        | Earlier v1-readiness analysis.                                                                                                                                                                                                                                  |
| `archive/`            | Retired material (`docs`, `examples`, `packages`, `test`).                                                                                                                                                                                                      |
| `.changeset/`         | Pending release notes (currently many deletions staged in the working tree).                                                                                                                                                                                    |
| `.github/`, `.husky/` | CI and git hooks.                                                                                                                                                                                                                                               |

## 2. Workspace and toolchain

- **Runtime / package manager:** Bun 1.4.0 (`packageManager`, `engines.bun >= 1.4.0`).
- **Workspaces:** `packages/*` and `examples/*`.
- **TypeScript:** 6.0.3 at the root; packages extend the root config for declaration builds.
- **Root scripts:** `workspace` (build/test/typecheck/lint loop), `ci`, `bench`,
  `bench:orm`, `perf:async`, `api:reference`, `verify:pack`, `verify:scaffold`.
- **Gate:** `bun run ci` = `scripts/ci-validate.ts` (typecheck → per-package tests →
  build → functionality suite).

## 3. Packages at a glance

| Package                 | Version | Role (from its manifest)                                                           |
| ----------------------- | ------- | ---------------------------------------------------------------------------------- |
| `@kwivajs/core`         | 1.0.0   | `defineApp`, `defineConfig`, `loadConfig`, context, logger, errors, model IR.      |
| `@kwivajs/http`         | 1.0.0   | Server, route engine, pipeline, WebSocket.                                         |
| `@kwivajs/data`         | 1.0.0   | `defineModel`, fluent typed query builder, migrations, seeders.                    |
| `@kwivajs/events`       | 1.0.0   | `defineEvent`, pub/sub, outbox, consumer dispatch.                                 |
| `@kwivajs/jobs`         | 1.0.0   | `defineJob`, `defineTask`, queue, scheduler.                                       |
| `@kwivajs/jobs-pg-boss` | 0.1.0   | Opt-in pg-boss durable queue engine.                                               |
| `@kwivajs/mail`         | 1.0.0   | `defineMail`, transports, template rendering.                                      |
| `@kwivajs/mail-resend`  | 0.1.0   | Resend mail transport.                                                             |
| `@kwivajs/auth`         | 1.0.0   | Sessions, `requireAuth`, `definePolicy`.                                           |
| `@kwivajs/storage`      | 1.0.0   | Disks API over Files SDK (sealed engine).                                          |
| `@kwivajs/workflows`    | 1.0.0   | Durable, resumable workflows backed by OpenWorkflow.                               |
| `@kwivajs/mcp`          | 1.0.0   | MCP v2 tools derived from models and controllers.                                  |
| `@kwivajs/client`       | 1.0.0   | Config-built client singleton, data hooks, WebSocket hooks.                        |
| `@kwivajs/ui`           | 1.0.0   | `definePage`, layout resolution, SSR, hydration.                                   |
| `@kwivajs/ui-kit`       | 0.0.1   | Base UI component source, tokens, Phosphor icons, view engines, charts.            |
| `@kwivajs/panel`        | 0.0.1   | Generated and curated back-office panel, dashboards, actions, operations screens.  |
| `@kwivajs/testing`      | 1.0.0   | In-process app test harness: `withApp` boot, in-process test client, DB lifecycle. |
| `@kwivajs/cli`          | 1.0.0   | `kwiva` binary: dev/build/test/migrate/seed/make:*, `defineCommand`.               |

## 4. Scale (Verified)

| Package      | Source files |       Lines | Test files |
| ------------ | -----------: | ----------: | ---------: |
| data         |          169 |      21,457 |         42 |
| core         |          146 |      13,139 |         40 |
| cli          |           89 |      10,508 |         17 |
| http         |           88 |      10,162 |         24 |
| jobs         |           75 |       9,791 |         25 |
| ui           |           71 |       8,779 |         18 |
| ui-kit       |          143 |       7,822 |          6 |
| panel        |           88 |       7,219 |         16 |
| auth         |           67 |       6,410 |         12 |
| events       |           42 |       4,921 |         12 |
| client       |           30 |       4,599 |          9 |
| workflows    |           24 |       3,216 |          6 |
| storage      |           25 |       2,917 |          8 |
| mcp          |           31 |       2,570 |          9 |
| testing      |           25 |       2,161 |          6 |
| jobs-pg-boss |           17 |       2,065 |          7 |
| mail         |           28 |       1,584 |          7 |
| mail-resend  |            2 |         115 |          1 |
| **Total**    |    **1,160** | **119,435** |    **265** |

## 5. Baseline commands

| Command             | Result (2026-12-15)                                                                                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bun run typecheck` | **Green** for all 18 packages (core, events, jobs, data, http, auth, mail, client, jobs-pg-boss, mail-resend, cli, storage, workflows, mcp, ui, testing, ui-kit, panel). Wall time not recorded in this run. |
| `bun run ci`        | Not yet re-run in this pass (see `01-current-state/testing-analysis.md`).                                                                                                                                    |
| `bun run bench`     | Not yet re-run in this pass (see `06-performance/`).                                                                                                                                                         |

## 6. Working-tree state (Verified)

- `git branch`: `main`.
- The tree is dirty: staged changeset deletions, a new changeset, and modified CI
  configuration were present at snapshot time.
- `HEAD` moved between the start of this pass and the snapshot
  (`ba34a17 docs(async-review): record the accepted architecture decisions`),
  which means another session is committing to the same tree.
- All work in this docset is analysis-only; no source file was modified.
