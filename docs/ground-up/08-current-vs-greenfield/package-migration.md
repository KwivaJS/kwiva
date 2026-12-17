# Package migration

> What happens to each current package. The package set stays at 18; responsibilities move.

## 1. Per package

| Package        | Action                         | What moves                                                                                                                                                        |
| -------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core`         | **Refactor in place**          | Kernel gains boot orchestration (moved from testing), provider registry replaces the service bag, runtime scope replaces 7 ALS, cache/KV lose process singletons. |
| `http`         | **Redesign**                   | Own `Bun.serve` dispatch + router. Lose `data`/`events` deps. Auto-REST mount and WS event bridge move out. `getElysia` removed.                                  |
| `data`         | **Refactor**                   | Keep DSL/IR/Kysely/dialect. Complete relations, real migration diff, fix or remove REST, keyset iteration, instance-scoped runtime.                               |
| `auth`         | **Refactor**                   | Keep Better Auth. Consolidate policy precedence, remove engine types from the barrel, kill the global policy registry.                                            |
| `client`       | **Refactor**                   | Keep Eden + TanStack Query. Instance-scoped client, fix WS config, remove dead header path.                                                                       |
| `cli`          | **Refactor**                   | Keep commands/generators. Depend on the kernel rather than testing. Finish or remove stubs (`config:cache`, `panel:build`, `panel:doctor`).                       |
| `events`       | **Refactor**                   | Instance-scoped bus. Queued listeners dispatch jobs instead of a private retry loop.                                                                              |
| `jobs`         | **Refactor**                   | Async queue contract, leases, instance ownership, one retry policy, database-backed outbox/failed registry.                                                       |
| `jobs-pg-boss` | **Retain**                     | Keep the adapter; remove engine types from the public API; add multi-process tests.                                                                               |
| `mail`         | **Refactor**                   | Deferral goes through jobs; transport selection coherent; remove stale comments.                                                                                  |
| `mail-resend`  | **Retain**                     | Small adapter; clear the active transport on uninstall.                                                                                                           |
| `mcp`          | **Retain**                     | Best seal; keep. Add custom-tool discovery to the shared boot path.                                                                                               |
| `panel`        | **Defer product completeness** | Not part of framework v1 criteria. Remove boot-time source writes; keep descriptors.                                                                              |
| `storage`      | **Refactor**                   | Guard every key in/out; lazy adapters; recording off by default; instance ownership.                                                                              |
| `testing`      | **Refactor**                   | Lose boot orchestration to the kernel; keep harness and fakes.                                                                                                    |
| `ui`           | **Refactor**                   | Collapse two SSR pipelines; fix staged headers and layout-head merging.                                                                                           |
| `ui-kit`       | **Defer polish**               | Not framework v1; add tests and remove unused modules when it is worked on.                                                                                       |
| `workflows`    | **Defer**                      | Experimental; not in the v1 work runtime.                                                                                                                         |

## 2. Packages added / removed

None. The boundary set survives; the edges and internal contracts change. This is
deliberate: package fragmentation is not a goal, and the current names already
map to recognizable concerns.

## 3. Version strategy

The current manifests say 1.0.0 for 14 packages, 0.1.0 for 2, 0.0.1 for 2. If
1.0.0 was **never published**, the redesigned set ships as 1.0.0 with a migration
guide. If it **was published**, the redesigned set is 2.0.0 (or the affected
packages get majors) and the old line is deprecated. This is an open question
until the registry state is checked (`10-decisions/open-questions.md`).

## 4. Import compatibility

During the migration, old entry points can be kept as deprecated re-exports for
one minor cycle:

```ts
// packages/testing/src/boot/index.ts (deprecated)
export { bootAppFromRoot as boot } from "@kwivajs/core/kernel";
```

`getElysia`, `configureDatabase` and the process-global cache/KV accessors are
**removed**, not re-exported: they are the architecture being replaced.

## 5. Changeset plan

- One changeset per migrated package with a migration note.
- A single `MIGRATION.md` describing every break.
- The CLI scaffold versions are updated in the same release.
