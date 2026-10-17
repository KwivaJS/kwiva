# Kwiva Implementation Plan — M0 to M8

This is the master checklist for building the Kwiva framework from scratch.
Every phase produces a shippable increment. Parallel tasks within a phase are
explicitly marked; tasks across phases are sequential (a phase's gate must pass
before the next begins).

## Reading order

| Document                  | Covers                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| `00-master-plan.md`       | This file — milestones, dependency graph, conventions                                               |
| `M0-foundation.md`        | Monorepo scaffold, toolchain, engine-seal gate, graph gate                                          |
| `M1-core.md`              | `@kwiva/core`: defineApp, defineConfig, loadConfig, context, logger, errors, IR                     |
| `M2-data.md`              | `@kwiva/data`: defineModel (built-in CRUD), field builder, migrations                               |
| `M3-http.md`              | `@kwiva/http`: Elysia routes, pipeline, WebSocket                                                   |
| `M4-ui.md`                | `@kwiva/ui`, `@kwiva/client`: definePage, layouts (folder convention), SSR, client singleton, hooks |
| `M5-auth.md`              | `@kwiva/auth`: auth config section, sessions, requireAuth, definePolicy                             |
| `M6-jobs.md`              | `@kwiva/jobs`: defineJob, defineTask, queue, scheduler                                              |
| `M7-events-mail.md`       | `@kwiva/events`, `@kwiva/mail`: defineEvent, defineMail                                             |
| `M8-release-candidate.md` | CLI, example app, docs, smoke tests, release prep                                                   |

## Milestone dependency graph

```
M0 (foundation)
 └─→ M1 (core)
      ├─→ M2 (data)     ─┐
      ├─→ M3 (http)     ─┤
      └─→ M7 (events)   ─┤ (needs core only)
           └─→ M5 (auth) ─┤ (needs data + http)
                └─→ M4 (ui) ─┤ (needs http + auth)
                     └─→ M6 (jobs) ─┘ (needs data + http)
                          └─→ M8 (release candidate)
```

M2, M3, M7 can start in parallel once M1 lands. M5 depends on M2+M3. M4
depends on M3+M5. M6 depends on M2+M3. M8 depends on everything.

## What "done" means per phase

Every phase ends with a **gate** — verification commands that must pass:

```bash
bun run typecheck && bun test && scripts/ci-validate.ts
```

Plus phase-specific commands documented in each phase file.

## Conventions

- **Every change gets a changeset.** After completing a phase (or a
  significant batch within it), create a changeset entry in `.changeset/`.
- **Skills are loaded per task.** Each task lists the `.agents/skills/` skill
  to load before starting work.
- **Commits are atomic.** Each batch within a phase produces one commit with a
  conventional commit message: `feat(scope): description`.
- **Parallel tasks have no shared state.** Tasks marked `[parallel]` write to
  different packages and can be done by separate agents simultaneously.
- **Documentation links reference the active spec.** All doc references point
  to `docs/framework/` files.
- **Convention-based naming.** All `defineX` factories use const declarations
  as identity — no string name arguments. The `const` name IS the construct's
  identity across the framework. **Const names must end with the construct type
  suffix** (except `defineModel`, which uses the entity name):
  `PostsController`, `AuthMiddleware`, `PostsService`, `PostPolicy`,
  `SendEmailJob`, `CleanupTask`, `MessagePostedEvent`, `WelcomeMail`,
  `ServeCommand`.

## Changeset workflow

After each phase gate passes:

```bash
bunx changeset   # follow prompts
```

The changeset config lives at the root in `.changeset/config.json`; it was
seeded from the archived workspace's config and is under version control.

## Package structure (10 packages)

| Package         | Owns                                                                                        | Depends on               |
| --------------- | ------------------------------------------------------------------------------------------- | ------------------------ |
| `@kwiva/core`   | defineApp, defineConfig, loadConfig, context, logger, errors, IR                            | nothing                  |
| `@kwiva/data`   | defineModel (fluent typed query builder + auto-exposed REST endpoints), migrations, seeders | core                     |
| `@kwiva/http`   | Elysia routes, pipeline, WebSocket, OpenAPI, model CRUD auto-routes                         | core, data               |
| `@kwiva/auth`   | auth config section, sessions, requireAuth, definePolicy                                    | core, data, http         |
| `@kwiva/client` | client singleton, data hooks, WS hooks (Eden + TanStack Query, ADR-0012)                    | core, http, auth         |
| `@kwiva/ui`     | definePage, layout resolution, SSR                                                          | core, http, auth, client |
| `@kwiva/jobs`   | defineJob, defineTask, queue, scheduler                                                     | core, data               |
| `@kwiva/events` | defineEvent, pub/sub, outbox                                                                | core                     |
| `@kwiva/mail`   | defineMail, transports, templates                                                           | core                     |
| `@kwiva/cli`    | `kwiva` binary, all commands, generators, defineCommand, dev/build/test toolchain           | core, data, http         |

## Phase summary

| Phase     | Milestone   | Packages                       | Key constructs                                                                     | Batches        |
| --------- | ----------- | ------------------------------ | ---------------------------------------------------------------------------------- | -------------- |
| M0        | Foundation  | root scaffold                  | tooling, gates                                                                     | 3              |
| M1        | Core        | `@kwiva/core`                  | defineApp, defineConfig, loadConfig, context, logger, IR                           | 4              |
| M2        | Data        | `@kwiva/data`                  | defineModel (fluent query builder + REST endpoints), migration                     | 5              |
| M3        | HTTP        | `@kwiva/http`                  | defineController, pipeline, WS                                                     | 6              |
| M4        | UI/Client   | `@kwiva/ui`, `@kwiva/client`   | definePage, layout resolution, SSR, client singleton, hooks, navigation, toolchain | 6              |
| M5        | Auth        | `@kwiva/auth`                  | auth config, sessions, policies, gates, login flows                                | 6              |
| M6        | Jobs        | `@kwiva/jobs`                  | defineJob, defineTask, queue, middleware, batches, observability                   | 7              |
| M7        | Events/Mail | `@kwiva/events`, `@kwiva/mail` | defineEvent, defineMail                                                            | 3              |
| M8        | Release     | CLI, example, docs             | `kwiva` binary, defineCommand, smoke tests                                         | 4              |
| **Total** |             | **10 packages**                | **19 constructs**                                                                  | **44 batches** |
