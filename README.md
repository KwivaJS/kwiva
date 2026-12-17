# Kwiva

**A batteries-included TypeScript application framework for Bun.**

Kwiva gives Bun applications a Laravel-shaped, opinionated structure without
leaving strict TypeScript: one package per concern, engines sealed behind their
wrapper packages, and every app-facing construct declared with a `defineX`
factory.

- **Documentation:** <https://kwiva.js.org>
- **Specification:** [`docs/framework/`](docs/framework/README.md)
- **Reference application:** [`examples/helpdesk-app`](examples/helpdesk-app)

## Why Kwiva

- **Bun all the way down.** Bun is the runtime, package manager, test runner and
  bundler. There is no Node compatibility shim and no second toolchain to keep
  in sync.
- **One way to declare things.** Application code imports only `@kwivajs/*`.
  Models, controllers, middleware, policies, jobs, events, mail, pages, MCP
  tools, workflows and commands are `defineX` factories discovered from their
  default folders — no registration boilerplate.
- **Engines are sealed.** Elysia, Eden, TanStack Query, Kysely, PGLite,
  Better Auth, pg-boss, Resend, evlog, Keyv and the Files SDK are imported only
  by the single `@kwivajs/*` package that wraps them. Swapping an engine is a
  wrapper change, not an application change.
- **Acyclic package graph.** The framework is a DAG of small packages; the
  dependency direction is enforced by a test so architecture drift fails CI.
- **Typed end to end.** Route contracts feed the typed client, the CLI emits
  route-tree types, and configuration sections are validated at boot.

## Requirements

- **Bun `>= 1.4.0`** — the only runtime and package manager.
- TypeScript `>= 5.9` for applications (the framework itself builds with
  TypeScript 6).

## Quick start

```bash
bun add -d @kwivajs/cli
bun x kwiva new my-app
cd my-app
bun install
bun run dev          # http://localhost:3000
bun run test         # in-process HTTP tests, no port required
```

The scaffold is runnable without edits: it ships dependencies, a strict
`tsconfig.json`, `bootstrap/app.ts`, `bootstrap/server.ts`, a welcome
controller, a first passing test, a `.env.example` and a README.

## Project shape

```text
my-app/
├── bootstrap/
│   ├── app.ts                # defineApp — the only wiring file
│   └── server.ts             # startApp() for a listening app
├── src/
│   ├── app/
│   │   ├── models/           # defineModel
│   │   ├── services/         # defineService
│   │   ├── policies/         # definePolicy
│   │   ├── events/           # defineEvent, defineListener, defineSubscriber
│   │   ├── jobs/             # defineJob
│   │   ├── tasks/            # defineTask
│   │   ├── commands/         # defineCommand
│   │   ├── workflows/        # defineWorkflow
│   │   ├── mcp/tools/        # defineMcpTool
│   │   ├── http/
│   │   │   ├── controllers/  # defineController
│   │   │   ├── middleware/   # defineMiddleware
│   │   │   └── contracts/    # defineContract
│   │   └── mail/             # defineMail declarations
│   ├── config/               # one plain config section per file
│   ├── database/
│   │   ├── migrations/       # defineMigration
│   │   ├── seeders/          # defineSeeder
│   │   └── factories/        # defineFactory
│   ├── ui/
│   │   ├── pages/            # definePage — file path is the route
│   │   ├── layouts/          # plain layout components
│   │   └── components/
│   └── modules/<scope>/      # feature modules mirroring the app tree
├── test/                     # withApp tests
├── .env.example
├── tsconfig.json
└── package.json
```

Configuration (`src/config/*.ts`), layouts (`src/ui/layouts/`) and the typed
client singleton are plain sections and folders, not factories. Everything the
framework discovers lives in a default folder and follows a const-name suffix
(`PostController`, `SendWelcomeEmailJob`, `InvoicePolicy`, …).

## Packages

Every public package publishes independently under `@kwivajs/*`. Framework
packages release together at `1.0.0`; optional adapters stay `0.x` until their
own maturity review.

| Package                                                      | What it provides                                                                               |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| [`@kwivajs/core`](packages/core/README.md)                   | Kernel: `defineApp`, `defineConfig`, `loadConfig`, context, logger, errors, cache/KV, model IR |
| [`@kwivajs/http`](packages/http/README.md)                   | Elysia server, controllers, middleware, contracts, WebSocket, OpenAPI docs                     |
| [`@kwivajs/data`](packages/data/README.md)                   | Models, fluent query builder, migrations, seeders, factories, Postgres search                  |
| [`@kwivajs/auth`](packages/auth/README.md)                   | Better Auth sessions, `requireAuth`, policies, gates, client hooks                             |
| [`@kwivajs/client`](packages/client/README.md)               | Typed RPC client, data hooks, forms, WebSocket hooks                                           |
| [`@kwivajs/ui`](packages/ui/README.md)                       | Pages, file-based routing, layouts, SSR, hydration, SEO                                        |
| [`@kwivajs/events`](packages/events/README.md)               | Domain events, listeners, subscribers, outbox, event fakes                                     |
| [`@kwivajs/jobs`](packages/jobs/README.md)                   | Queued jobs, chains, batches, retries, worker and cron scheduler                               |
| [`@kwivajs/mail`](packages/mail/README.md)                   | Mailables, transports, Markdown/HTML rendering, attachments                                    |
| [`@kwivajs/storage`](packages/storage/README.md)             | Disk API over the sealed Files SDK: local, memory, S3, GCS, Azure, Vercel Blob                 |
| [`@kwivajs/mcp`](packages/mcp/README.md)                     | MCP v2 tools from models, controllers and custom `defineMcpTool` declarations                  |
| [`@kwivajs/workflows`](packages/workflows/README.md)         | Durable, resumable workflows backed by OpenWorkflow and Postgres                               |
| [`@kwivajs/testing`](packages/testing/README.md)             | `withApp` harness, in-process test client, per-test database lifecycle                         |
| [`@kwivajs/cli`](packages/cli/README.md)                     | The `kwiva` binary: dev, build, test, migrations, generators, MCP and queue commands           |
| [`@kwivajs/audit`](packages/audit/README.md)                 | Audit trail: append-only events, redaction, hash chaining, retention                           |
| [`@kwivajs/i18n`](packages/i18n/README.md)                   | Locale catalogs, translation, pluralization and request locale resolution                      |
| [`@kwivajs/image`](packages/image/README.md)                 | Image processing, conversions and storage integration (sharp sealed)                           |
| [`@kwivajs/notifications`](packages/notifications/README.md) | Multi-channel notifications: mail, database, broadcast, webhook                                |
| [`@kwivajs/panel`](packages/panel/README.md)                 | Generated/curated back-office panel, dashboards, actions and ops screens (0.x)                 |
| [`@kwivajs/ui-kit`](packages/ui-kit/README.md)               | Base UI component source, tokens, Phosphor icons, view engines and charts (0.x)                |
| [`@kwivajs/jobs-pg-boss`](packages/jobs-pg-boss/README.md)   | Opt-in pg-boss durable queue engine                                                            |
| [`@kwivajs/mail-resend`](packages/mail-resend/README.md)     | Opt-in Resend mail transport                                                                   |

## Documentation

The full docset is published at **<https://kwiva.js.org>**. The same content
lives in this repository:

| Start here                                                                                 | What it answers                                       |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| [`docs/framework/01-executive-summary.md`](docs/framework/01-executive-summary.md)         | What Kwiva is, in five minutes                        |
| [`docs/framework/03-architecture-overview.md`](docs/framework/03-architecture-overview.md) | Layers, request flow, package topology                |
| [`docs/framework/06-package-map.md`](docs/framework/06-package-map.md)                     | Every package and its public surface                  |
| [`docs/framework/07-feature-catalog.md`](docs/framework/07-feature-catalog.md)             | Every app-facing construct, with signatures           |
| [`docs/framework/10-database.md`](docs/framework/10-database.md)                           | Models, queries, migrations, seeding                  |
| [`docs/framework/11-server.md`](docs/framework/11-server.md)                               | Request lifecycle, routing, middleware, auth, REST    |
| [`docs/framework/12-ui.md`](docs/framework/12-ui.md)                                       | Pages, layouts, SSR, hydration                        |
| [`docs/framework/13-workflows.md`](docs/framework/13-workflows.md)                         | Durable, resumable workflows                          |
| [`docs/framework/cli-reference.md`](docs/framework/cli-reference.md)                       | `kwiva` commands, signatures and I/O                  |
| [`docs/framework/api-reference.md`](docs/framework/api-reference.md)                       | Generated factory table and export index              |
| [`docs/framework/migration-guide.md`](docs/framework/migration-guide.md)                   | 0.x → 1.0 upgrade checklist                           |
| [`docs/auth.md`](docs/auth.md)                                                             | Better Auth engine, config, plugins and authorization |

## Examples

- [`examples/helpdesk-app`](examples/helpdesk-app) — the reference application:
  tenancy, SSR, policies, events, jobs, mail, storage, search, MCP, durable
  workflows and feature modules.
- [`examples/todo-app-m4-m7`](examples/todo-app-m4-m7) — a smaller app covering
  the core request/database/client path.

## Testing

`@kwivajs/testing` boots the real application in-process, with a fresh PGLite
database per test file and an in-process HTTP client:

```ts
import { withApp } from "@kwivajs/testing";

test(
  "create + list a todo",
  withApp(async ({ client }) => {
    await client.TodosController.create({ body: { title: "Ship v1" } });
    const rows = await client.TodosController.list();
    expect(rows[0].title).toBe("Ship v1");
  })
);
```

## Development

Bun is the runtime and package manager.

```bash
bun install
bun run ci        # typecheck → lint → unit tests → examples → build → functionality gates
bun run build     # build every package
bun run test      # test every package
bun run typecheck # typecheck every package
bun run lint      # lint packages, tests, examples and scripts
```

Release probes run separately:

```bash
bun run verify:pack       # pack the CLI and install it into a temp project
bun run verify:scaffold   # scaffold, typecheck and test a fresh app
```

`scripts/workspace.ts` and `scripts/ci-validate.ts` are the single toolchain;
there is no second task runner.

### Gates

| Gate                        | Guards                                                                                         |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| `engine-imports.test.ts`    | An engine is imported only by the `@kwivajs/*` package that owns it.                           |
| `graph.test.ts`             | The `@kwivajs/*` graph is acyclic; core has no framework dependencies; no unused runtime deps. |
| `barrel-surface.test.ts`    | Public barrel exports stay additive.                                                           |
| `size-budget.test.ts`       | File and function size budgets hold; the committed baseline may only shrink.                   |
| `folder-convention.test.ts` | Every domain folder under `src` has an `index.ts`.                                             |

## Versioning and releases

Packages are versioned independently with [Changesets](https://github.com/changesets/changesets)
and published publicly to npm under `@kwivajs/*`. Internal dependencies use
`workspace:*` and are rewritten at publish time.

```bash
bun x changeset            # describe a change
bun x changeset version    # apply pending changesets
bun run ci                 # green before publishing
bun x changeset publish    # publish changed packages and tags
```

## Contributing

Read [`AGENTS.md`](AGENTS.md) for contributor and agent conventions, and
[`docs/engineering-coding-standard.md`](docs/engineering-coding-standard.md)
for the engineering rules. A framework change starts in the docset: a new
construct is a `defineX` factory, a new engine wrapper is a new ADR, and a
behavior change is documented before it is built.
