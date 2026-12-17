# Kwiva Implementation Plan — M0 to M11 (M12 deferred)

This is the master checklist for building the Kwiva framework from scratch.
Every phase produces a shippable increment. Parallel tasks within a phase are
explicitly marked; tasks across phases are sequential (a phase's gate must pass
before the next begins).

## Reading order

| Document                  | Covers                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------- |
| `00-master-plan.md`       | This file — milestones, dependency graph, conventions                                                   |
| `M0-foundation.md`        | Monorepo scaffold, toolchain, engine-seal gate, graph gate                                              |
| `M1-core.md`              | `@kwivajs/core`: defineApp, defineConfig, loadConfig, context, logger, errors, IR                       |
| `M2-data.md`              | `@kwivajs/data`: defineModel (built-in CRUD), field builder, migrations                                 |
| `M3-http.md`              | `@kwivajs/http`: Elysia routes, pipeline, WebSocket                                                     |
| `M4-ui.md`                | `@kwivajs/ui`, `@kwivajs/client`: definePage, layouts (folder convention), SSR, client singleton, hooks |
| `M5-auth.md`              | `@kwivajs/auth`: auth config section, sessions, requireAuth, definePolicy                               |
| `M6-jobs.md`              | `@kwivajs/jobs`: defineJob, defineTask, queue, scheduler                                                |
| `M7-events-mail.md`       | `@kwivajs/events`, `@kwivajs/mail`: defineEvent, defineMail                                             |
| `M8-release-candidate.md` | CLI, example app, docs, smoke tests, release prep                                                       |
| `M11-data-platform.md`    | `@kwivajs/storage`, core cache/KV, Postgres FTS search, `@kwivajs/mcp` (ADR-0018–0022)                  |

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
depends on M3+M5. M6 depends on M2+M3. M8 depends on everything. M11 (data
platform) depends on M0–M10 and landed after M8; M12 (derivation — Studio and
ui-kit) is deferred and depends on M11.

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

## Package structure (19 packages)

| Package                     | Owns                                                                                        | Depends on                                             |
| --------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `@kwivajs/core`             | defineApp, defineConfig, loadConfig, context, logger, errors, IR                            | nothing                                                |
| `@kwivajs/data`             | defineModel (fluent typed query builder + auto-exposed REST endpoints), migrations, seeders | core                                                   |
| `@kwivajs/http`             | Elysia routes, pipeline, WebSocket, OpenAPI, model CRUD auto-routes                         | core, data                                             |
| `@kwivajs/auth`             | auth config section, sessions, requireAuth, definePolicy                                    | core, data, http                                       |
| `@kwivajs/client`           | client singleton, data hooks, WS hooks (Eden + TanStack Query, ADR-0012)                    | core, http, auth                                       |
| `@kwivajs/ui`               | definePage, layout resolution, SSR                                                          | core, http, auth, client                               |
| `@kwivajs/jobs`             | defineJob, defineTask, queue, scheduler                                                     | core, data                                             |
| `@kwivajs/events`           | defineEvent, pub/sub, outbox                                                                | core                                                   |
| `@kwivajs/mail`             | defineMail, transports, templates                                                           | core                                                   |
| `@kwivajs/cli`              | `kwiva` binary, all commands, generators, defineCommand, dev/build/test toolchain           | core, data, http, storage, search, mcp                 |
| `@kwivajs/testing`          | in-process app harness, shared boot seam, DB-per-test lifecycle                             | core, data, http, auth, ui, client, jobs, events, mail |
| `@kwivajs/storage`          | files-sdk disks API, storage config section, `assetUrl()`, fakes/assertions                 | core                                                   |
| `@kwivajs/search`           | search config validation, `searchAcross`, reindex                                           | core, data                                             |
| `@kwivajs/mcp`              | MCP v2 tools from models/controllers, `defineMcpTool`, stdio + HTTP server                  | core, http, auth, data                                 |
| `@kwivajs/auth-better-auth` | Better Auth adapter selected by `auth.driver` (no adapter factory)                          | core, data, http                                       |
| `@kwivajs/jobs-pg-boss`     | pg-boss queue adapter selected by `jobs.driver` (no adapter factory)                        | jobs                                                   |
| `@kwivajs/mail-resend`      | Resend transport selected by `mail.transport` (no adapter factory)                          | mail                                                   |
| `@kwivajs/mail-smtp`        | SMTP transport selected by `mail.transport` (no adapter factory)                            | mail                                                   |
| `@kwivajs/store-redis`      | Redis cache/KV driver selected by `cache`/`kv` `driver` (no adapter factory)                | core                                                   |

Provider adapter packages are selected from plain `src/config/*.ts` sections.
They expose internal builders or installers, never public `defineX` factories
or `make:` targets.

## Phase summary

| Phase     | Milestone     | Packages                                                             | Key constructs                                                                                            | Batches        |
| --------- | ------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------- |
| M0        | Foundation    | root scaffold                                                        | tooling, gates                                                                                            | 3              |
| M1        | Core          | `@kwivajs/core`                                                      | defineApp, defineConfig, loadConfig, context, logger, IR                                                  | 4              |
| M2        | Data          | `@kwivajs/data`                                                      | defineModel (fluent query builder + REST endpoints), migration                                            | 5              |
| M3        | HTTP          | `@kwivajs/http`                                                      | defineController, pipeline, WS                                                                            | 6              |
| M4        | UI/Client     | `@kwivajs/ui`, `@kwivajs/client`                                     | definePage, layout resolution, SSR, client singleton, hooks, navigation, toolchain                        | 6              |
| M5        | Auth          | `@kwivajs/auth`                                                      | auth config, sessions, policies, gates, login flows                                                       | 6              |
| M6        | Jobs          | `@kwivajs/jobs`                                                      | defineJob, defineTask, queue, middleware, batches, observability                                          | 7              |
| M7        | Events/Mail   | `@kwivajs/events`, `@kwivajs/mail`                                   | defineEvent, defineMail                                                                                   | 3              |
| M8        | Release       | CLI, example, docs                                                   | `kwiva` binary, defineCommand, smoke tests                                                                | 4              |
| M11       | Data platform | `@kwivajs/storage`, `@kwivajs/search`, `@kwivajs/mcp`, core cache/KV | storage facade/config, Keyv cache/KV, `.search()`/`db.searchable`, `defineMcpTool`, platform CLI commands | 4              |
| **Total** |               | **19 packages**                                                      | **23 constructs**                                                                                         | **48 batches** |

M12 (derivation — `@kwivajs/panel`, `@kwivajs/ui-kit`) is deferred, not planned
into this total.
