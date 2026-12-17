# helpdesk-app

Broadest Kwiva reference app: workspaces and memberships, tickets, comments,
attachments, tags and activity, SSR pages, the typed client, policies and
gates, domain events and listeners, jobs and scheduled tasks, durable queue,
durable escalation workflows, mail, storage, cache/KV, Postgres full-text
search, MCP tools, CLI commands, the Panel back office, UI-kit components,
i18n catalogs, audit trail, image conversions, multi-channel notifications and
the opt-in Resend mail transport.

## Run

```bash
bun install
bun run dev            # kwiva dev (kernel + shared boot seam)
bun run typecheck
bun test
```

Hermetic defaults: PGLite database, pg-boss durable queue using pg-boss's
native PGLite adapter (no external broker), memory mail/cache/KV, local disks
under `storage/`. Set `DATABASE_URL` to run pg-boss and durable workflows
against a real Postgres; see `.env.example` for the other opt-in providers.
The queue is stopped and restored on teardown so each test is isolated.

Durable workflows run on the same embedded PGLite by default, so `kwiva dev`
polls them in-process: high/urgent tickets start the `ticket-escalation`
workflow (SLA wait -> agent acknowledgement -> owner escalation). With
`DATABASE_URL` the workflow backend is Postgres instead; `kwiva dev` still
runs the worker, and a deployment can move it to its own process:

```bash
DATABASE_URL=postgres://... kwiva workflows:work --concurrency=4
```

The workflow listener is a no-op when no runtime is initialized, and tests can
use `withWorkflows` for the in-memory engine or the PGLite backend directly.

## Architecture

The app is split into feature modules (ADR-0108) under `src/modules/<scope>/`;
each mirrors the global app tree and is declared by one `module.ts`:

| Module      | Owns                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `desk`      | tickets, comments, attachments, tags, activity, search, events, listeners, jobs, tasks, MCP tools, `/w/:slug` pages |
| `workspace` | workspaces, memberships, profiles, settings, workspace dashboard                                                    |
| `accounts`  | sign-in and sign-up pages over the mounted Better Auth handler                                                      |

App-level code that is shared across modules stays global: `src/config/*.ts`,
`src/app/auth/` (session + workspace middleware), `src/app/contracts.ts`,
`src/app/http/helpers.ts`, `src/ui/{components,layouts,lib}/`, and the database
migrations, factories and seeders.

## Feature map

| Feature                  | Where                                                                    |
| ------------------------ | ------------------------------------------------------------------------ |
| App + kernel composition | `src/bootstrap/app.ts`                                                   |
| Auth runtime + policies  | `bootstrap/policies.ts`, `src/app/auth/`, `src/config/auth.ts`           |
| Config sections          | `src/config/*.ts` (incl. `audit.ts`, `locale.ts`, `panel.ts`)             |
| Feature modules          | `src/modules/*/module.ts`                                                |
| Models, auto REST, FTS   | `src/modules/*/models/`, `src/database/migrations/`                      |
| Services + tenancy       | `src/modules/*/services/`                                                |
| Policies/gates           | `src/modules/*/policies/`                                                |
| Custom workflow routes   | `src/modules/*/http/`                                                    |
| Events + bus + listeners | `src/modules/desk/events/`, `src/modules/desk/listeners/`                |
| Mail                     | `src/modules/desk/mail/`, `src/bootstrap/mail.ts`                         |
| Jobs/tasks               | `src/modules/desk/jobs/`, `src/modules/desk/tasks/`                      |
| Durable workflows        | `src/modules/desk/workflows/`, `src/config/workflows.ts`                 |
| MCP tools                | `src/modules/desk/mcp/tools/`                                            |
| CLI commands             | `src/modules/desk/commands/`                                             |
| Notifications            | `src/app/notifications/`, `src/app/models/notification.ts`               |
| Panel back office        | `src/app/panel/`, `src/config/panel.ts`, `src/ui/layouts/panel/`          |
| Translations             | `src/lang/<locale>/`, `src/config/locale.ts`                              |
| Audit trail              | `src/config/audit.ts`, `audit()` calls in `src/modules/desk/services/`    |
| Pages/layouts            | `src/modules/*/ui/pages/`, `src/ui/layouts/`                              |
| Tests                    | `test/`                                                                  |

## Packages exercised

Every `@kwivajs/*` package is a workspace dependency of this app:

| Area            | Packages                                                                        |
| --------------- | ------------------------------------------------------------------------------- |
| Kernel + HTTP   | `core`, `http`, `client`, `ui`, `ui-kit`                                          |
| Data platform   | `data`, `storage`, `mcp`, `image`                                                 |
| Auth            | `auth`                                                                           |
| Async runtime   | `events`, `jobs`, `jobs-pg-boss`, `workflows`, `notifications`                    |
| Messaging       | `mail`, `mail-resend`                                                              |
| Content + admin | `i18n`, `panel`                                                                   |
| Governance      | `audit`                                                                           |
| Developer       | `cli`, `testing`                                                                  |

## Auth

Better Auth is the only credentials/session engine (`@kwivajs/auth`, mounted at
`/api/auth`). The app's `users` table is a profile directory: `ProfileService`
ensures one row per Better Auth identity, using the same id, so tickets,
comments, memberships and activity keep relational FKs. Registration creates
an account; the first workspace is created from the signed-in home page.

## Composition

`src/bootstrap/app.ts` is the only composition file. Its `defineApp({...})`
declarations (migrations, auth policies, queue engine, event context, MCP
tools/scope, page middleware) are applied by the shared `bootAppFromRoot`
seam, so `kwiva dev`, `kwiva serve` and the tests boot the same app. There is
no app-owned server file: `kwiva dev` also runs the queue, scheduler and
workflow workers in-process, while a deployment can run the durable workflow
worker separately with `kwiva workflows:work`.

Better Auth owns identity; app modules own the domain.
