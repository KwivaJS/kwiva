# 00 — README and package inventory

Audited on 2026-12-17 against the working tree on `main` (after `f478ae2`) and
the public npm registry.

## Publishable packages

All 22 workspace packages under `packages/` are `public` (none is `private`).
Every repository version matched the registry's `latest` dist-tag at audit
time.

| Package                  | Directory                | Version | Maturity class       | Responsibility                                                              |
| ------------------------ | ------------------------ | ------- | -------------------- | --------------------------------------------------------------------------- |
| `@kwivajs/core`          | `packages/core`          | 1.0.0   | Core framework       | Kernel: app definition, config, context, logger, errors, cache/KV, model IR |
| `@kwivajs/http`          | `packages/http`          | 1.0.0   | Core framework       | Server, routing, pipeline, contracts, WebSocket, OpenAPI                    |
| `@kwivajs/data`          | `packages/data`          | 1.0.0   | Core framework       | Models, query builder, migrations, seeders, factories, search               |
| `@kwivajs/auth`          | `packages/auth`          | 1.0.0   | Core framework       | Sessions, auth middleware, policies, gates, client hooks                    |
| `@kwivajs/client`        | `packages/client`        | 1.0.0   | Core framework       | Typed RPC client, data hooks, forms, WebSocket hooks                        |
| `@kwivajs/ui`            | `packages/ui`            | 1.0.0   | Core framework       | Pages, file-based routing, layouts, SSR, hydration                          |
| `@kwivajs/events`        | `packages/events`        | 1.0.0   | Core framework       | Events, listeners, subscribers, outbox, fakes                               |
| `@kwivajs/jobs`          | `packages/jobs`          | 1.0.0   | Core framework       | Queued jobs, chains, batches, worker, scheduler                             |
| `@kwivajs/mail`          | `packages/mail`          | 1.0.0   | Core framework       | Mailables, transports, rendering, attachments                               |
| `@kwivajs/storage`       | `packages/storage`       | 1.0.0   | Core framework       | Disk API over a sealed files engine                                         |
| `@kwivajs/mcp`           | `packages/mcp`           | 1.0.0   | Core framework       | MCP tools from models, controllers and custom tools                         |
| `@kwivajs/workflows`     | `packages/workflows`     | 1.0.0   | Core framework       | Durable, resumable workflows on Postgres                                    |
| `@kwivajs/testing`       | `packages/testing`       | 1.0.0   | Core framework       | `withApp` harness, in-process client, DB lifecycle                          |
| `@kwivajs/cli`           | `packages/cli`           | 1.0.0   | Core framework       | The `kwiva` binary and all commands                                         |
| `@kwivajs/audit`         | `packages/audit`         | 1.0.0   | Core framework       | Append-only audit trail                                                     |
| `@kwivajs/i18n`          | `packages/i18n`          | 1.0.0   | Core framework       | Catalogs, translation, pluralization, locale resolution                     |
| `@kwivajs/image`         | `packages/image`         | 1.0.0   | Core framework       | Image pipeline and conversions                                              |
| `@kwivajs/notifications` | `packages/notifications` | 1.0.0   | Core framework       | Multi-channel notifications                                                 |
| `@kwivajs/panel`         | `packages/panel`         | 0.0.1   | Supporting (pre-1.0) | Back-office panel, dashboards, ops screens                                  |
| `@kwivajs/ui-kit`        | `packages/ui-kit`        | 0.0.1   | Supporting (pre-1.0) | Component source, tokens, icons, views, charts                              |
| `@kwivajs/jobs-pg-boss`  | `packages/jobs-pg-boss`  | 0.1.0   | Optional adapter     | Durable Postgres-backed queue                                               |
| `@kwivajs/mail-resend`   | `packages/mail-resend`   | 0.1.0   | Optional adapter     | Hosted mail transport                                                       |

No internal-only or deprecated package exists in the workspace.

## Other READMEs in scope

| README                            | Role                     | Action in this pass |
| --------------------------------- | ------------------------ | ------------------- |
| `README.md` (root)                | Framework introduction   | Rewritten           |
| `docs/framework/README.md`        | Docset landing           | Positioning added   |
| `examples/helpdesk-app/README.md` | Reference application    | Reviewed; unchanged |
| `packages/*/README.md`            | 22 package landing pages | All rewritten       |

## Published-vs-repository differences

- **README drift:** `@kwivajs/mail` and `@kwivajs/mail-resend` have newer READMEs
  in the repository than on the registry. Every other package README matches
  the published copy.
- **Descriptions:** every registry `description` matches the repository
  manifest.
- **License:** no manifest declares a `license`, and the registry shows none.
  No `LICENSE` file exists in the repository.
- **Funding:** no package declares funding metadata.

## Requirements observed

- Bun `>= 1.4.0` in every manifest.
- Postgres optional for most packages; required for durable workflows.
- TypeScript required for application code; the scaffold pins `^5.7.0` and the
  framework itself builds with TypeScript 6.
