# Full-feature Kwiva example: Help Desk

**Status:** proposed plan. No implementation work is included here.

This plan defines a new example application at `examples/helpdesk-app`. It is
intended to be the broadest current reference app: every shipped framework
feature through M11/R2b has a concrete, exercised role. It is deliberately more
complex than the existing todo examples.

`@kwivajs/panel` and `@kwivajs/ui-kit` are proposed M12 work and are out of scope.

## 1. Product shape

App name: `helpdesk-app`  
Package: `examples/helpdesk-app`, private, version `0.1.0`.

### Core workflow

1. A user registers or logs in.
2. The user joins or creates a workspace.
3. The user submits a ticket with subject, body, priority, tags, and attachments.
4. Agents triage, assign, comment on, search, and resolve tickets.
5. Events notify watchers by mail, record activity, invalidate cache, and
   broadcast live feed updates.
6. Scheduled tasks close stale tickets and clean up files for soft-deleted
   attachments.
7. CLI commands seed demo data, reindex search, export tickets, and print MCP
   configuration.
8. Agents/tools use generated model tools and custom `defineMcpTool` tools
   against the same app services.

### Domain model

| Model        | Purpose                | Notable options and relations                                                                           |
| ------------ | ---------------------- | ------------------------------------------------------------------------------------------------------- |
| `User`       | Identity               | `hasMany(Membership)`, `hasMany(Ticket)`; password scrypt hash via `@kwivajs/auth`                      |
| `Workspace`  | Tenant root            | `hasMany(Membership)`, `hasMany(Ticket)`, slug, settings JSON                                           |
| `Membership` | User-to-workspace role | `belongsTo(User)`, `belongsTo(Workspace)`, role `owner \| agent \| viewer`                              |
| `Ticket`     | Main entity            | workspace, requester, assignee; `tenantField`, `softDelete`, `audit`, `search`, `permission: "tickets"` |
| `Comment`    | Ticket discussion      | `belongsTo(Ticket)`, `belongsTo(User)`, `tenantField`                                                   |
| `Attachment` | Uploaded file metadata | `belongsTo(Ticket)`, storage key, mime, size, tenant scope                                              |
| `Tag`        | Label                  | `manyToMany(Ticket)` through `TicketTag`                                                                |
| `TicketTag`  | Pivot relation         | explicit model for many-to-many demonstration                                                           |
| `Activity`   | Audit/activity feed    | action JSON, actor, subject type/id, tenant scope                                                       |

Migrations add foreign keys, unique indexes such as `(workspace_id, user_id)`
on memberships, and Postgres full-text search/GIN support for `tickets`.

## 2. Feature-to-package matrix

| Feature              | How the example exercises it                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------ |
| `defineApp`          | `bootstrap/app.ts` declares the app; default folders are discovered                                    |
| `defineConfig`       | `src/config/*.ts` for app, database, auth, cache, kv, storage, search, mcp, logger, jobs, events, mail |
| Models and auto REST | Auto CRUD at `/api/tickets`, `/api/comments`, etc.                                                     |
| Relations            | `belongsTo`, `hasMany`, `manyToMany`, pivot model                                                      |
| Model options        | `tenantField`, `globalScopes`, `softDelete`, `audit`, `casts`, `permission`, `search`, scopes, hooks   |
| Contracts            | `defineContract` with `v` schemas for custom workflow routes                                           |
| Controllers          | `/api/desk/*` aggregate/workflow routes, avoiding auto-REST collisions                                 |
| Middleware           | session loading, require auth, workspace resolution, membership check, ticket binding                  |
| Policies and gates   | `TicketPolicy`, `WorkspacePolicy`, gates for owner/agent/viewer abilities                              |
| Auth                 | email/password, sessions, register/login/logout/me, data-backed `UserStore`                            |
| Pages/SSR            | dashboard, login/register, ticket list/detail/new, search, activity, settings                          |
| UI client            | `client` singleton, `ClientProvider`, data hooks, `Link`, soft navigation                              |
| WebSocket            | live ticket feed with channel policy and session-aware upgrade                                         |
| Events/listeners     | ticket created/commented/status-changed/attachment-added events; activity, mail, broadcast listeners   |
| Jobs                 | digest mail, CSV export to storage, search-index warm job                                              |
| Tasks                | close stale tickets, purge soft-deleted attachment files                                               |
| Mail                 | `TicketCreatedMail`, `TicketAssignedMail`, `TicketDigestMail`, memory transport in tests               |
| Storage              | local attachment and export disks, tenant-prefixed keys, signed URLs, list/delete/copy/move            |
| Cache                | workspace summary counts, tag invalidation on ticket mutations                                         |
| KV                   | idempotency keys, UI preferences, webhook/notification dedupe with TTL                                 |
| Search               | declarative Postgres FTS on Ticket, `/api/desk/search`, `kwiva search:reindex`                         |
| MCP                  | generated model tools plus custom tools; HTTP mount and `kwiva mcp` stdio                              |
| Commands             | `defineCommand` for seed, export, stats, reindex helpers                                               |
| Factories/seeders    | `defineFactory`, `defineSeeder`, idempotent demo workspace/users/tickets                               |
| OpenAPI              | Scalar docs through the boot seam                                                                      |
| Testing              | custom composition-root harness, hermetic PGLite per test file, memory mail, temporary storage         |

## 3. Proposed layout

```text
examples/helpdesk-app/
├── bootstrap/
│   ├── app.ts                       # defineApp({ name: "helpdesk-app" })
│   └── server.ts                    # custom composition root + start entry
├── src/
│   ├── config/
│   │   ├── app.ts
│   │   ├── database.ts
│   │   ├── auth.ts
│   │   ├── client.ts                # plain browser-safe config, as in m4-m7
│   │   ├── cache.ts
│   │   ├── kv.ts
│   │   ├── storage.ts
│   │   ├── search.ts
│   │   ├── mcp.ts
│   │   ├── logger.ts
│   │   ├── jobs.ts                  # optional section validated by the boot seam
│   │   ├── events.ts                # optional section validated by the boot seam
│   │   └── mail.ts                  # optional section validated by the boot seam
│   ├── app/
│   │   ├── auth/
│   │   │   ├── user-store.ts
│   │   │   └── middleware.ts
│   │   ├── models/
│   │   │   ├── user.ts
│   │   │   ├── workspace.ts
│   │   │   ├── membership.ts
│   │   │   ├── ticket.ts
│   │   │   ├── comment.ts
│   │   │   ├── attachment.ts
│   │   │   ├── tag.ts
│   │   │   ├── ticket-tag.ts
│   │   │   └── activity.ts
│   │   ├── services/
│   │   │   ├── ticket-service.ts
│   │   │   ├── workspace-service.ts
│   │   │   ├── search-service.ts
│   │   │   ├── attachment-service.ts
│   │   │   ├── activity-service.ts
│   │   │   └── notification-service.ts
│   │   ├── http/
│   │   │   ├── contracts/           # imported by controllers, not discovered
│   │   │   │   ├── tickets.ts
│   │   │   │   ├── comments.ts
│   │   │   │   ├── attachments.ts
│   │   │   │   └── search.ts
│   │   │   ├── controllers/
│   │   │   │   ├── desk-ticket.ts
│   │   │   │   ├── desk-comment.ts
│   │   │   │   ├── desk-attachment.ts
│   │   │   │   ├── desk-search.ts
│   │   │   │   └── ticket-feed.ts
│   │   │   └── middleware/
│   │   │       ├── load-session.ts
│   │   │       ├── resolve-workspace.ts
│   │   │       ├── require-membership.ts
│   │   │       └── bind-ticket.ts
│   │   ├── policies/                # definePolicy and defineGate (make:gate target)
│   │   │   ├── ticket-policy.ts
│   │   │   ├── workspace-policy.ts
│   │   │   └── workspace-role.ts    # XGate const suffix
│   │   ├── events/                  # defineEvent declarations
│   │   │   ├── ticket-created.ts
│   │   │   ├── ticket-commented.ts
│   │   │   ├── ticket-status-changed.ts
│   │   │   └── attachment-added.ts
│   │   ├── listeners/               # defineListener units (make:listener target)
│   │   │   ├── record-activity-listener.ts
│   │   │   ├── send-ticket-mail-listener.ts
│   │   │   ├── broadcast-ticket-event-listener.ts
│   │   │   └── invalidate-ticket-cache-listener.ts
│   │   ├── jobs/
│   │   │   ├── send-digest-job.ts
│   │   │   ├── export-tickets-job.ts
│   │   │   └── warm-search-index-job.ts
│   │   ├── tasks/
│   │   │   ├── close-stale-tickets-task.ts
│   │   │   └── purge-attachments-task.ts
│   │   ├── mail/                    # imported, not discovered
│   │   │   ├── ticket-created-mail.ts
│   │   │   ├── ticket-assigned-mail.ts
│   │   │   └── ticket-digest-mail.ts
│   │   ├── commands/
│   │   │   ├── desk-seed.ts
│   │   │   ├── desk-export.ts
│   │   │   └── desk-stats.ts
│   │   └── mcp/
│   │       └── tools/
│   │           ├── search-tickets-tool.ts
│   │           ├── ticket-stats-tool.ts
│   │           └── triage-ticket-tool.ts
│   ├── ui/
│   │   ├── layouts/
│   │   │   ├── root.tsx
│   │   │   └── workspace.tsx
│   │   ├── lib/
│   │   │   ├── services.ts
│   │   │   └── client.ts
│   │   └── pages/
│   │       ├── index.tsx
│   │       ├── login.tsx
│   │       ├── register.tsx
│   │       └── w/[slug]/
│   │           ├── index.tsx
│   │           ├── tickets/index.tsx
│   │           ├── tickets/new.tsx
│   │           ├── tickets/$id.tsx
│   │           ├── search.tsx
│   │           ├── activity.tsx
│   │           └── settings.tsx
│   ├── database/
│   │   ├── migrations/
│   │   │   ├── 0001_create_workspaces.ts
│   │   │   ├── 0002_create_users_and_memberships.ts
│   │   │   ├── 0003_create_tickets.ts
│   │   │   ├── 0004_create_comments_attachments_tags.ts
│   │   │   ├── 0005_create_activities_and_fts.ts
│   │   │   └── index.ts
│   │   ├── factories/
│   │   │   ├── workspace-factory.ts
│   │   │   ├── user-factory.ts
│   │   │   └── ticket-factory.ts
│   │   └── seeders/
│   │       └── demo-seeder.ts
│   └── .kwiva/                      # generated, gitignored
│       ├── entry.client.tsx
│       └── types/route-tree.gen.ts
├── storage/                         # local disk files, gitignored
├── test/
│   ├── harness.ts
│   ├── auth.test.ts
│   ├── tenancy.test.ts
│   ├── http-contracts.test.ts
│   ├── pages.test.ts
│   ├── search.test.ts
│   ├── storage.test.ts
│   ├── cache-kv.test.ts
│   ├── events-jobs-mail.test.ts
│   ├── mcp.test.ts
│   └── cli.test.ts
├── .env.example
├── package.json
├── tsconfig.json
└── README.md
```

Route folder names must match the repo's actual file-based routing convention.
Use the existing m4-m7 page filenames as the reference and adjust `$slug`/`$id`
naming during implementation.

Construct naming follows the catalog: `XEvent`, `XListener`, `XJob`, `XTask`,
`XMail`, `XPolicy`, `XGate`, `XCommand`, `XTool`, and so on. Every new public
construct ships with its `defineX` factory and a corresponding `make:*`
generator target.

## 4. HTTP surface

### Auto REST

Keep model routes enabled for the main models:

```text
/api/workspaces
/api/users
/api/memberships
/api/tickets
/api/comments
/api/attachments
/api/tags
/api/activities
```

This demonstrates model-generated CRUD, validation, tenancy scoping, soft
deletes, and policy ability names such as `tickets.read`.

### Custom workflow routes

Use a distinct `/api/desk` prefix so there is no collision with auto REST:

```text
GET    /api/desk/summary
POST   /api/desk/tickets/:id/assign
POST   /api/desk/tickets/:id/status
GET    /api/desk/tickets/:id/comments
POST   /api/desk/tickets/:id/comments
POST   /api/desk/tickets/:id/attachments
GET    /api/desk/tickets/:id/attachments
GET    /api/desk/search?q=...
GET    /api/desk/tickets/feed          # WebSocket
```

Each custom route gets a `defineContract` with request schemas and response
views. Errors use the framework envelope; field validation errors assert
`error.fields`.

### Pages

```text
/                                  dashboard
/login
/register
/w/:slug                           workspace overview
/w/:slug/tickets
/w/:slug/tickets/new
/w/:slug/tickets/:id
/w/:slug/search
/w/:slug/activity
/w/:slug/settings
```

Page detail routes are page-owned, as in the existing example: HTML by default,
`{ component, url, props }` JSON when `Accept: application/json`. `redirect()`
maps to 302; `notFound()` maps to a 404 shell.

## 5. Composition root and boot strategy

Use the **m4-m7 custom composition root** as the primary pattern, not `withApp`:

- `loadConfig()`
- apply the config-section validation/initialization behavior for M11 sections
- `configureDatabase()` and `migrate()`
- register models
- register policies and gates
- instantiate services once
- register auth controllers and sessions
- boot discovered controllers, middleware, jobs, events, tasks, MCP tools, and pages
- mount the MCP HTTP handler explicitly
- expose `createHelpdeskServer()` that does not listen, so tests drive `server.handle`
- expose `startHelpdeskServer()` for `kwiva dev`/manual start

Reason: `withApp` does not currently instantiate app services or initialize all
M11 sections. The shared seam is useful, but this example needs broader boot
control to honestly demonstrate every feature.

## 6. Tenancy, policies, and auth

### Tenancy

There is no built-in tenancy middleware, so the example adds one:

- resolve workspace from the authenticated session's active workspace plus an
  `x-workspace` header or route slug
- verify membership before setting the tenant
- call `runWithTenant({ tenantId: workspace.id }, () => next(ctx))`
- use model `tenantField: "workspaceId"` plus global scopes
- configure storage with `tenant.scoped: true`
- rely on ambient tenant scope for cache/KV key prefixing

Cross-tenant reads must return 404 or empty results, never leak data.

### Policies

- `WorkspacePolicy`: `read`, `update`, `manageMembers`
- `TicketPolicy`: `list`, `read`, `create`, `update`, `delete`, `assign`, `comment`
- Gates in `src/app/policies/`: workspace owner/agent/viewer checks

Abilities are plural-tolerant, matching `@kwivajs/auth`.

### Auth

- data-backed `UserStore` over the `User` model
- `hashPassword` / `verifyPassword`
- register/login/logout/me using `@kwivajs/auth` controllers
- session middleware on both API and page routes
- WebSocket upgrade uses the same session resolution

## 7. M11 data platform usage

### Configuration and environment

Every `src/config/*.ts` section is a plain `defineConfig({...})` section — no
factory. Config values read the environment at module load; `loadConfig` then
applies its own `SECTION_KEY` overrides (e.g. `APP_PORT`, `DATABASE_POOL_MAX`)
on top, followed by built-in defaults. There is no `src/config/client.ts`: the
CLI's generated client entry falls back to `window.location.origin`.

Two `env()` forms are used in this example:

```ts
import { defineConfig, env } from "@kwivajs/core";

// Most sections: keyed form. Laravel-style coercion, default only when UNSET.
//   "42" -> 42, "true" -> true, "false" -> false, "empty" -> "", unset -> default
export default defineConfig({
  name: env("APP_NAME", "helpdesk-app"),
  port: env("APP_PORT", 3000),
  enabled: env("MCP_ENABLED", true),
});

// cache.ts and kv.ts: raw no-key form, `||` also falls back on an empty string.
const E = env();
export default defineConfig({
  prefix: E.CACHE_PREFIX || "helpdesk",
  namespace: E.KV_NAMESPACE || "helpdesk",
});
```

Consequences of the keyed form: `APP_NAME=""` stays `""` (no fallback), and a
string field such as `app.name` becomes a number/boolean if the env value is
`"42"`/`"true"` (coercion is intentional; section validators reject invalid
shapes such as a non-integer `app.port`). An omitted default returns
`undefined` when the variable is unset — `env("DATABASE_DATABASE")` is the
pattern for optional fields — while `env("K", null)` explicitly returns `null`.
The `||` form in `cache.ts`/`kv.ts` keeps raw strings.

Secrets are never stored as literal values. Fields that need adapter
credentials carry `EnvRefs` **names** (`env: { url: "CACHE_URL" }`,
`{ sessionSecret: "AUTH_SESSION_SECRET" }`, `{ DATABASE_URL: "DATABASE_URL" }`);
`checkEnvRefs` enforces `UPPER_SNAKE` names and `readEnvRef` reads the value at
runtime. `"fixed_var"` fallbacks in this file are non-secret defaults only.
`PGLite`/`DATABASE_URL` and pg-boss defaults are documented in `database.ts`
and `jobs.ts`.

### Storage

```ts
// src/config/storage.ts
default: "attachments"
disks:
  attachments: local ./storage/attachments
  exports: local ./storage/exports
tenant: { scoped: true, prefix: "helpdesk" }
```

Demonstrate:

- `put`, `get`, `head`, `exists`, `list`, `signedUrl`, `signedUploadUrl`,
  `copy`, `move`, `delete`
- `assetUrl()` for a small logo/static asset
- `kwiva storage:sync`, `kwiva storage:clear`, `kwiva doctor`

### Cache and KV

- cache: workspace ticket counts, tag `tickets:<workspaceId>`, invalidation from listeners
- KV: idempotency keys for repeated assignment/comment commands, TTL-based
  notification dedupe, user UI preferences
- tests assert tenant isolation and TTL/tag invalidation

### Search

- `Ticket` declares `search: { fields: ["subject", "body"], language: "english" }`
- migration declares `db.searchable("tickets", ...)`
- custom `/api/desk/search` applies tenant and policy prefilters before calling model search
- soft-deleted tickets are excluded
- CLI `kwiva search:reindex Ticket` and `kwiva doctor` capability check are exercised

### MCP

- `src/config/mcp.ts`: enabled, session auth, route `/mcp`,
  `models: ["Ticket", "Comment", "Tag"]`
- generated model CRUD tools use repository-backed handlers
- custom tools:
  - `SearchTicketsTool`
  - `TicketStatsTool`
  - `TriageTicketTool`
- HTTP handler mounted manually at `/mcp` in the composition root
- `kwiva mcp` stdio and `kwiva mcp:print-config` verified
- `resolveScope` receives already-resolved user/session/tenant/abilities

Known MCP constraint: generated controller tools need a `ControllerExecutor`.
This example intentionally avoids that path and uses model tools plus custom
service-backed tools.

## 8. Jobs, events, mail, and realtime

### Events

| Event                      | Listeners                                                 |
| -------------------------- | --------------------------------------------------------- |
| `TicketCreatedEvent`       | activity, mail to watchers, broadcast, cache invalidation |
| `TicketCommentedEvent`     | activity, mail to assignee/watchers, broadcast            |
| `TicketStatusChangedEvent` | activity, mail to requester, cache invalidation           |
| `AttachmentAddedEvent`     | activity, broadcast                                       |

### Jobs

- `SendDigestJob`: batches unread activity into mail
- `ExportTicketsJob`: writes CSV to the `exports` disk and returns a signed URL
- `WarmSearchIndexJob`: touches searchable tickets after bulk seed

### Tasks

- `CloseStaleTicketsTask`: cron, daily
- `PurgeAttachmentsTask`: cron, removes files for soft-deleted attachments

### Realtime

- `ticket-feed.ts` declares `api.ws("/api/desk/tickets/feed", ...)`
- upgrade runs session and membership middleware
- socket subscribes to `helpdesk.tickets.<workspaceId>`
- `channel(name).policy(...)` rechecks membership at subscribe time
- events broadcast through `broadcastEvent(...)` from listeners

### Mail

Mail bodies are raw email-safe HTML. The example avoids markdown-in-mail
assumptions because inline markdown stays literal in the current m4-m7 pattern.

## 9. CLI commands, generators, factories, seeders

### Commands

- `kwiva desk:seed` — idempotent demo data
- `kwiva desk:export --workspace=<slug>` — CSV export via job/storage
- `kwiva desk:stats --workspace=<slug>` — counts/status/priority breakdown
- `kwiva desk:reindex` — delegates search reindex helper

### Generators

Use `make:*` generators to scaffold representative units, then customize:

- `make:config`
- `make:service`
- `make:model`
- `make:controller`
- `make:contract`
- `make:middleware`
- `make:policy`
- `make:gate`
- `make:job`
- `make:task`
- `make:event`
- `make:listener`
- `make:mail`
- `make:factory`
- `make:migration`
- `make:seeder`
- `make:page`
- `make:command`
- `make:mcp-tool`

Generator output must satisfy the folder-convention gate.

### Seed data

`demo-seeder.ts` upserts stable keys:

- workspace `acme-support`
- users owner/agent/viewer with scrypt passwords
- memberships for each role
- tags `billing`, `bug`, `urgent`, `question`
- 12–20 tickets across statuses and priorities
- comments and activity for a few tickets

Factories generate extra tickets for tests and load scenarios.

## 10. Testing strategy

Adapt `examples/todo-app-m4-m7/test/harness.ts`:

- fresh PGLite per test file
- `createHelpdeskServer()` with test config overrides
- memory mail transport
- file/memory cache and KV under temp dirs
- temporary local storage disks
- reset all module globals between tests
- no nested `withApp` reliance

| Suite                      | Covers                                                                  |
| -------------------------- | ----------------------------------------------------------------------- |
| `auth.test.ts`             | register/login/logout/me, password hashing, session tamper              |
| `tenancy.test.ts`          | cross-workspace isolation, membership gates, storage/cache/KV prefixes  |
| `http-contracts.test.ts`   | custom routes, error envelope, `error.fields`, pagination               |
| `pages.test.ts`            | SSR, redirect/notFound, JSON detail response, hydration seed            |
| `search.test.ts`           | FTS, tenant prefilter, soft-delete exclusion, reindex                   |
| `storage.test.ts`          | upload, signed URL, list, copy/move/delete, tenant key shape            |
| `cache-kv.test.ts`         | cache tags, invalidation, KV TTL/idempotency                            |
| `events-jobs-mail.test.ts` | listeners, mail bodies, job dispatch, task handlers                     |
| `mcp.test.ts`              | in-process client, generated model tools, custom tools, HTTP auth guard |
| `cli.test.ts`              | command discovery, seed/stats smoke, doctor output                      |

Add a real WebSocket test if the existing HTTP test utilities make it
straightforward; otherwise cover channel policy and broadcast bridging directly
and document the gap.

## 11. Delivery phases with review stops

Stop after each phase for review.

### Phase 0 — Foundation and gates

- package scaffolding, configs, migrations, models, tenancy middleware, auth
  store, composition root, harness
- Gate: typecheck, migrate, seed, login works, cross-tenant isolation test passes

### Phase 1 — HTTP, policies, pages, client

- policies/gates, contracts, custom controllers, auth controllers, layouts/pages, client hooks
- Gate: full ticket lifecycle via HTTP and SSR, OpenAPI generated, error envelope asserted

### Phase 2 — Realtime, events, jobs, tasks, mail

- events/listeners, mailables, jobs, tasks, WS feed, channel policy
- Gate: event to mail, activity, broadcast, and cache invalidation test passes

### Phase 3 — Data platform M11

- storage, cache, KV, search, MCP HTTP and stdio
- Gate: upload/signed URL, tenant-scoped cache/KV, FTS, in-process MCP test passes

### Phase 4 — CLI and completeness

- commands, generators, factories, seeders, README
- Gate: all CLI commands run against seeded data; doctor clean

### Phase 5 — Hardening

- full test suite, `bun run ci`, functionality suite, size budget, folder
  convention, barrel surface, engine seals, graph gates
- Gate: green pipeline, no new framework API/ADR changes

## 12. Known deviations and constraints to preserve

1. **Custom composition root is primary.** `withApp` remains useful but does not
   instantiate services or initialize M11 sections fully.
2. **MCP HTTP is not auto-mounted.** Mount `createMcpServerHandler(...)` manually.
   `auth: "none"` is not acceptable.
3. **Page modules stay isomorphic.** No runtime imports of `@kwivajs/core`,
   `@kwivajs/data`, auth internals, or engines from page files. Use type-only
   service imports via `ctx.context.services`.
4. **Auto REST collisions avoided.** Auto CRUD stays on `/api/{model}`; custom
   workflows live under `/api/desk`.
5. **No client config section.** `src/config/client.ts` was removed; the CLI
   generated entry falls back to `baseUrl: window.location.origin`. Keep any
   browser-side config plain data and engine-free if reintroduced.
6. **Error envelope shape:** `error.fields`, not a flattened field map.
7. **Mail is raw HTML.** Do not expect markdown rendering.
8. **No engine imports outside owners.** App code imports only framework-facing
   `@kwivajs/*` packages plus React peers.
9. **No framework API changes.** Model IR stays frozen/additive; no ADR
   amendment or barrel export changes needed.
10. **Pre-flight working tree check.** Re-check `git status`, `git log`, and
    generated `dist/` directories before implementation. If compiled tests
    duplicate suites or cause "already registered" failures, clear the generated
    output locally rather than editing unrelated package configs.

## Definition of done

The example is complete when:

- every shipped framework package has a real, exercised role;
- the app can be dev-started, built, typechecked, seeded, tested, and driven via CLI;
- the pipeline passes:

```bash
bun run ci
bun test test/functionality/ --path-ignore-patterns="archive"
```

- no engine seal, package graph, barrel surface, size budget, or folder
  convention gate regresses;
- the README maps each feature to a concrete file and command so a reader can
  follow it as a reference app.
