# Package architecture (greenfield)

> The final package set, justified by boundaries rather than history.

## 1. Decision rule

A package exists when it owns one of:

1. a **sealed engine** (Kysely, Better Auth, Elysia or whatever replaces it),
2. an **optional capability** that must be installable alone (jobs, mail, storage, UI),
3. a **stable public contract** consumed by many packages (core),
4. **developer tooling** that must not be a runtime dependency (cli, testing).

Otherwise code lives in the package that owns the concern.

## 2. The set (18, same names)

| Package        | Owns                                                                | Depends on                   |
| -------------- | ------------------------------------------------------------------- | ---------------------------- |
| `core`         | contracts + kernel + primitives + cache/KV                          | none                         |
| `http`         | HTTP engine (server, router, middleware, context, WS, SSE, OpenAPI) | core                         |
| `data`         | ORM + DB + migrations + search                                      | core                         |
| `auth`         | identity, sessions, policies, gates                                 | core, http, data             |
| `events`       | event bus + listeners                                               | core                         |
| `jobs`         | durable work runtime                                                | core                         |
| `jobs-pg-boss` | pg-boss engine adapter                                              | jobs                         |
| `mail`         | mailables + transports                                              | core                         |
| `mail-resend`  | Resend adapter                                                      | mail                         |
| `storage`      | disks + assets                                                      | core                         |
| `mcp`          | MCP tools + transports                                              | auth, http, data             |
| `panel`        | admin product                                                       | http, data, jobs, ui, ui-kit |
| `client`       | typed client + TanStack Query                                       | core (types)                 |
| `ui`           | pages, SSR, navigation, islands                                     | core, http/shared            |
| `ui-kit`       | React components + tokens                                           | none                         |
| `workflows`    | durable workflows (deferred/optional)                               | core, jobs?                  |
| `testing`      | test harness + fakes                                                | core, http, data, and fakes  |
| `cli`          | binary, generators, dev/build/serve, codegen                        | all (tooling only)           |

## 3. Key decisions

### `http` depends only on `core`

Today `http` depends on `data` and `events`. That couples the HTTP engine to the
application stack and makes the lightweight experience import the ORM. In the
greenfield graph:

- auto-REST moves to `data` (it already produces `RestRouteSpec`) or to a small integration in the app layer;
- the WebSocket event bridge moves to `events`/`auth` via a typed seam;
- OpenAPI model schemas receive the model IR structurally (core type), not the data engine.

### The kernel stays in `core`

Splitting a separate `@kwivajs/app` package was considered and rejected for v1:

- the kernel depends on config, context, logger and modules, all in core;
- Bun server deployments do not need aggressive tree-shaking;
- one more package means one more build, version and import decision.

If startup profiling later shows the kernel dominating a lightweight app, it can
split without an API break (the public import stays `@kwivajs/core`).

### `testing` is not on the production path

Boot orchestration moves to the kernel. `testing` provides `createTestApp`,
fakes and assertions only. The CLI depends on the kernel, not on testing.

### `workflows` is deferred

Two durable execution engines (jobs and workflows) is a v1 complexity that the
reference study does not justify. Keep the package but mark it experimental, or
implement workflows as a jobs capability later.

### `panel` and `ui-kit` are products, not foundation

They may lag versions (0.x) without blocking v1 of the framework. The framework's
v1 is defined by core + http + data + auth + jobs + events + mail + storage +
client + cli + testing.

## 4. Entry-point policy

| Package | Root                                         | Subpaths                                                                           |
| ------- | -------------------------------------------- | ---------------------------------------------------------------------------------- |
| core    | app-facing contracts + defineApp             | `/kernel`, `/errors`, `/helpers`, `/collection`, `/standard-schema`, `/bun-native` |
| http    | routing/controller/middleware/context/server | `/shared` (browser-safe)                                                           |
| data    | model + query + migrations                   | `/testing`                                                                         |
| ui      | browser                                      | `/server`                                                                          |
| panel   | browser                                      | `/server`, `/build`                                                                |
| mcp     | contract                                     | `/server`                                                                          |
| client  | all                                          | none                                                                               |
| cli     | all                                          | none                                                                               |

Every subpath is justified by a different consumer or environment. No internal
subpaths.

## 5. Version policy

- Independent semver via changesets.
- `core` and `http` move together only when a contract changes.
- Adapters (`jobs-pg-boss`, `mail-resend`) track their base package's peer range.
- Products (`panel`, `ui-kit`) may stay 0.x during v1.

## 6. Rejected package ideas

| Idea                                   | Rejected because                                                               |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| `@kwivajs/router`                      | The router is inseparable from the HTTP engine's context and performance path. |
| `@kwivajs/validation`                  | Standard Schema + engine sealing already cover it; no engine to own.           |
| `@kwivajs/database` separate from data | Only one SQL consumer exists; split when a second appears.                     |
| `@kwivajs/container`                   | The provider registry belongs to the kernel.                                   |
| `@kwivajs/app`                         | See §3.                                                                        |
| `@kwivajs/middleware`                  | Middleware is an HTTP concept with no independent engine.                      |
