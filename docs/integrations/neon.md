# Neon platform integration plan

This plan is for framework maintainers adding Neon deployment support to Kwiva.
It describes what you build, which Kwiva package owns each Neon capability, and
how you verify each wave.

The target shape is one Kwiva application running in two modes from the same
source tree:

- **Development:** Bun runs the source directly. `bun run dev` boots the app
  with PGLite or a local Postgres, the Bun.SQL dialect, and `import.meta.main`.
- **Production:** Bun's bundler compiles that same source into a Node.js 24
  Fetch-handler bundle. Neon Functions hosts the bundle on a branch, with
  branch-scoped Postgres and platform services injected as environment
  variables.

`@kwivajs/neon` owns both sides of the production path: it builds the Functions
bundle and deploys it. `@kwivajs/cli` exposes thin `kwiva neon:*` commands that
delegate to that package.

## Scope and non-scope

**In scope**

- The `@kwivajs/neon` provider package and its subpath exports.
- The dual-runtime build target: Bun dev source and a Bun-bundled Neon Functions
  bundle for production.
- A Node-compatible Postgres dialect in `@kwivajs/data` for the Functions runtime.
- Neon Postgres, connection pooling, migrations, and environment contract.
- `neon.ts`, Functions, branching, preview environments, and CI workflows.
- Neon Realtime, Object Storage, Managed Better Auth, Data API, AI Gateway,
  Management SDK, and MCP boundary decisions.
- CLI commands, ADRs, engine-seal entries, graph checks, barrel snapshots,
  tests, changesets, and framework docs.
- A concrete full-app deployment walkthrough for `examples/todo-app-m4-m7`.

**Out of scope**

- Replacing `@kwivajs/jobs` with Functions. Neon Functions are not a durable
  queue.
- Replacing Kysely with `@neondatabase/serverless`. The Function runtime is
  long-lived, so it uses a module-scope `pg` Pool over TCP.
- Replacing Kwiva auth with Managed Better Auth.
- Creating a speculative AI package or production MCP surface.
- Committing or publishing any of this work.

| Field                  | Value                                                                            |
| ---------------------- | -------------------------------------------------------------------------------- |
| Status                 | Proposed                                                                         |
| Research date          | 2026-11-17                                                                       |
| Source of truth        | `https://neon.com/llms.txt`, linked Neon docs, `https://bun.com/docs/bundler.md` |
| Related execution plan | `docs/r1-r2-r3.md`                                                               |
| Sequence               | Start after the R2b changesets land green                                        |
| Gate model             | ADR-gated, like the R3 new-engine track                                          |

## Source basis

This plan uses Neon's own documentation and Bun's bundler reference:

- [Bun bundler](https://bun.com/docs/bundler.md)
- [Neon documentation index](https://neon.com/llms.txt)
- [neon.ts reference](https://neon.com/docs/reference/neon-ts.md)
- [Tour the Neon backend](https://neon.com/docs/get-started/backend-overview.md)
- [Choose a connection method](https://neon.com/docs/connect/choose-connection.md)
- [Production checklist](https://neon.com/docs/get-started/production-checklist.md)
- [Branching workflow primer](https://neon.com/docs/get-started/workflow-primer.md)
- [CI and preview branching](https://neon.com/branching/ci-preview-workflows.md)
- [Neon Functions overview](https://neon.com/docs/compute/functions/overview.md)
- [Get started with Neon Functions](https://neon.com/docs/compute/functions/get-started.md)
- [Functions environment variables](https://neon.com/docs/compute/functions/environment-variables.md)
- [Functions runtime limits](https://neon.com/docs/compute/functions/reference/runtime-limits.md)
- [Realtime overview](https://neon.com/docs/realtime/overview.md)
- [Realtime with Kysely](https://neon.com/docs/realtime/examples/kysely.md)
- [Managed Better Auth](https://neon.com/docs/auth/overview.md)
- [Object Storage overview](https://neon.com/docs/storage/overview.md)
- [Data API overview](https://neon.com/docs/data-api/overview.md)
- [Neon Management SDK](https://neon.com/docs/reference/typescript-sdk.md)
- [Neon MCP Server](https://neon.com/docs/ai/neon-mcp-server.md)

## What Neon is

Neon is a backend platform around Lakebase Postgres from Databricks. It
provides more than a Postgres connection string. The platform includes:

- **Lakebase Postgres** with autoscaling, scale-to-zero, instant restore, and
  native branching.
- **`neon.ts`**, a committed TypeScript config file that declares services and
  branch policy. `neon deploy` provisions and reconciles those services and
  injects standard environment variables.
- **Branch-aware services**. Postgres, Object Storage, Functions, Auth, and
  other services follow branches with service-specific lifecycle behavior.
- **Managed Better Auth**, which stores users, sessions, and OAuth
  configuration in the `neon_auth` schema and isolates auth state per branch.
- **Realtime**, which makes SQL queries live and provides a Kysely adapter and
  transaction-id-based optimistic mutation settlement. Realtime is beta.
- **Neon Functions**, long-running serverless handlers on Node.js 24 with a
  Fetch `Request` and `Response` interface. A function is any module whose
  default export has a `fetch(request)` method returning a `Response`. Neon
  explicitly describes Functions as not a job queue.
- **Object Storage**, an S3-compatible, branch-aware store for files and user
  uploads.
- **Data API**, a PostgREST-compatible HTTP interface for browsers, edge
  runtimes, and serverless functions. It validates JWTs and enforces Postgres
  Row-Level Security.
- **Management tooling**: CLI, Management API, `@neon/sdk`, Terraform provider,
  and MCP Server. Neon recommends the MCP Server for development and testing,
  not production.

## Why this is platform integration

Kwiva already seals Kysely, PGLite, and Bun.SQL behind `@kwivajs/data`. The work
is not just passing a connection string. It is mapping Neon services to Kwiva
seams without leaking Neon engines into app code, and making the same app boot
on two runtimes.

Full platform integration means each Neon capability has an explicit owner:

| Neon capability            | Kwiva owner and seam                                                          |
| -------------------------- | ----------------------------------------------------------------------------- |
| Lakebase Postgres over TCP | `@kwivajs/data` config and dialects; `@kwivajs/neon` config helpers           |
| Functions build and deploy | `@kwivajs/neon/build` and `@kwivajs/neon/deploy`, exposed by `@kwivajs/cli`   |
| Branching and `neon.ts`    | `@kwivajs/neon/deploy`                                                        |
| Management SDK             | `@kwivajs/neon/sdk`                                                           |
| Realtime                   | `@kwivajs/neon/realtime`, consumed by `@kwivajs/events` and `@kwivajs/client` |
| Object Storage             | `@kwivajs/neon/storage`, consumed by `@kwivajs/storage`                       |
| Managed Better Auth        | `@kwivajs/neon` config; `@kwivajs/auth` coexistence boundary                  |
| Data API                   | `@kwivajs/neon/data-api`, optional in `@kwivajs/client`                       |
| AI Gateway                 | `@kwivajs/neon/ai`, deferred by ADR                                           |
| MCP                        | `@kwivajs/neon/mcp`, development-only in `@kwivajs/mcp`                       |
| Production checklist       | Docs, CLI validation, and operational guidance                                |

One provider package gives one engine-seal owner, one config surface, and one
place for `defineNeon`, `defineNeonProject`, `defineNeonFunction`, and the
`make:` generators.

## Runtime and deployment shape

### Development

`bun run dev` executes the Kwiva source directly on Bun:

- `src/bootstrap/dev.ts` boots through `import.meta.main`.
- The Bun.SQL dialect talks to PGLite or local Postgres.
- Config and units are discovered from disk by `@kwivajs/core`.
- No build step and no Neon account are required.

### Production

`@kwivajs/neon` compiles the same source into a Neon Function:

1. `@kwivajs/neon/build` calls `Bun.build()` with `target: "node"` and
   `format: "esm"`. The output is a single Node-compatible module whose default
   export is the web-standard Fetch handler Neon expects.
2. `@kwivajs/neon/deploy` generates `neon.ts`, points the function's `source` at
   the built bundle, runs migrations on the direct connection, then deploys
   through the Neon CLI or Management SDK.
3. Neon hosts the bundle on the branch. The branch's `DATABASE_URL` and service
   credentials are injected at runtime.

The prod entry is intentionally thin:

```ts
// src/bootstrap/function.ts
import { defineNeonFunction } from "@kwivajs/neon/functions";

import { createTodoServer } from "./server";

// Module scope: one app instance and one pg Pool per isolate.
const booted = await createTodoServer();

export default defineNeonFunction({
  fetch: (request) => booted.server.handle(request),
});
```

### Why Bun's bundler can do this

The Bun bundler supports `target: "node"`, which prioritizes the `"node"`
export condition. Two properties make the build possible and also define its
constraints:

- `format: "esm"` supports top-level `await` and `import.meta`, both of which
  the app and Kwiva use.
- `target: "node"` **does not polyfill the `Bun` global or `bun:*` modules.**
  Every Bun-only import must be out of the Functions module graph.

Bun also provides the two levers used to enforce that:

- `conditions: ["kwiva-neon"]` selects Neon-specific package exports, so
  `@kwivajs/data` can resolve a `pg` dialect instead of the Bun.SQL dialect.
- `files` injects a generated in-memory manifest, so runtime disk discovery is
  not needed inside the deployed bundle.

`env: "disable"` is mandatory. Neon injects branch-scoped values at runtime;
inlining `DATABASE_URL` at build time would be both wrong and a credential
leak.

### Functions are the runtime, not the queue

The full Kwiva HTTP app runs in the Function. Durable work still runs through
`@kwivajs/jobs` against Neon Postgres. A Function may enqueue a job or perform
short `waitUntil` follow-up work, but no queue guarantee depends on Function
uptime. Neon can evict and restart an isolate at any time; treat that as a
process restart.

## Runtime seam audit

Every row is a place where "works on Bun" does not automatically mean "works on
Node.js 24". Each fix is a tracked change in the phases below.

| Seam             | Bun dev today                                     | Neon Functions (Node.js 24)                                    | Fix                                                                                                                                      |
| ---------------- | ------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Entrypoint       | `import.meta.main` → `startTodoServer()`          | No listening socket; `import.meta.main` is not the boot signal | Add `src/bootstrap/function.ts` exporting `{ fetch }`; eliminate the dev boot block via `define`                                         |
| DB driver        | `bun-sql.ts` imports `{ SQL } from "bun"`         | Hard failure: `bun` cannot resolve                             | Add a sealed `pg` dialect in `@kwivajs/data`; resolve it with the `"kwiva-neon"` export condition so `bun-sql.ts` never enters the graph |
| Pool lifecycle   | Bun.SQL owns its pool                             | Module-scope `pg` Pool needs `attachDatabasePool`              | The `pg` dialect accepts an `onPool` hook; `@kwivajs/neon/functions` passes `attachDatabasePool`. `@kwivajs/neon` never imports `pg`.    |
| Config loader    | `loadConfig("src/config", APP_ROOT)` reads disk   | Source tree is not in the bundle                               | Generate a virtual config module with `Bun.build({ files })`; dev keeps disk loading                                                     |
| App discovery    | `assembleApp(app, APP_ROOT)` scans `src/`         | Same problem                                                   | Emit a generated manifest module at build time; select dev-discovery or baked-manifest via a build-time constant                         |
| Layout discovery | `discoverLayouts(APP_ROOT)` scans disk            | `import.meta.url` points at the bundle                         | Bake layouts and the asset manifest into the generated module                                                                            |
| `APP_ROOT`       | Derived from `import.meta.url`                    | Resolves relative to the deployed bundle                       | Inject a literal with `define`; never derive it from `import.meta.url` in prod                                                           |
| HTTP server      | `new Elysia()`; `start()` calls `elysia.listen()` | `listen()` needs a Node adapter; `handle()` is web-standard    | Call only `server.handle(request)` in the Function entry. Spike F0 verifies Elysia `handle()` on Node 24.                                |
| WebSocket / SSE  | Elysia native                                     | Supported by Neon, needs Node adapter wiring                   | Phase F5; not in the first ship                                                                                                          |
| Migrations       | `await migrate(migrations)` on every boot         | Runs once per isolate: races and repeated DDL                  | Migrate in the deploy step on the direct URL; keep an advisory-lock guard in boot as defense                                             |
| Environment      | `.env` → `process.env`                            | Neon injects at runtime                                        | `env: "disable"`; parse with `@neon/env` via `@kwivajs/neon`                                                                             |
| Lifecycle        | SIGINT stops the Bun server                       | SIGINT, then a 5-second forced stop                            | Register a short SIGINT flush in the Function entry; no pool draining required                                                           |
| Static assets    | CLI writes the browser bundle to disk             | Bundle must be self-contained                                  | Emit client assets as a separate build output; `publicPath` targets Object Storage or a CDN prefix                                       |

## Package decision — `@kwivajs/neon`

Create a separate public package named `@kwivajs/neon`, starting at version
`0.0.1`. It owns Neon engines and the production build/deploy path, and exposes
only Kwiva-shaped APIs.

Dependency direction:

```text
@kwivajs/core  ←  @kwivajs/neon  ←  @kwivajs/cli  ←  example app
```

- `@kwivajs/neon` depends on `@kwivajs/core`.
- `@kwivajs/cli` depends on `@kwivajs/neon`; commands are thin delegating wrappers.
- No package depends on `@kwivajs/cli`.
- `@kwivajs/data` does not depend on `@kwivajs/neon`.
- Other Kwiva packages consume structural adapter contracts or receive an
  adapter from the app composition root.

### Subpath exports

| Subpath                   | Responsibility                                                                | Engine                         |
| ------------------------- | ----------------------------------------------------------------------------- | ------------------------------ |
| `@kwivajs/neon`           | `defineNeon`, `createNeonProvider`, `neonDatabaseConfig`, env contract        | none                           |
| `@kwivajs/neon/build`     | `buildNeonFunctions` wrapping `Bun.build`, generated manifest, bundle gates   | none                           |
| `@kwivajs/neon/deploy`    | `defineNeonProject`, `neon.ts` schema, migrations, branch ops, deploy         | Neon config package, Neon SDK  |
| `@kwivajs/neon/sdk`       | `createNeonClient` with normalized results                                    | `@neon/sdk`                    |
| `@kwivajs/neon/realtime`  | Realtime adapter, query sealing, txid helpers                                 | Neon Realtime SDK              |
| `@kwivajs/neon/storage`   | S3-compatible disk driver and signed URL helper                               | Chosen S3 SDK                  |
| `@kwivajs/neon/functions` | `defineNeonFunction`, `attachDatabasePool` hook, `parseEnv`, `waitUntil` shim | `@neon/functions`, `@neon/env` |
| `@kwivajs/neon/data-api`  | Optional Data API client                                                      | `fetch`                        |
| `@kwivajs/neon/ai`        | AI Gateway client                                                             | `fetch`                        |
| `@kwivajs/neon/mcp`       | Development-only MCP config                                                   | none                           |

Subpaths keep engine loading narrow. An app that only uses Neon Postgres does
not load the Realtime, S3, or AI Gateway engines.

`@kwivajs/neon/build` and `@kwivajs/neon/deploy` are the only package-owned path
to production. `@kwivajs/cli` does not implement build or deploy logic itself.

### Database contract

`@kwivajs/neon` does not add a Neon query dialect. `neonDatabaseConfig()` returns
a standard `DatabaseConfig`:

```ts
{
  driver: "postgres",
  url: pooledUrl,
  directUrl,
  pool: { max: 5 },
}
```

Add `directUrl` to `packages/data/src/dialect/config.ts` as an additive field.
The running app uses the pooled URL. Migrations and admin work use the direct
URL.

For the Functions runtime, `@kwivajs/data` gains a second sealed dialect:

- `src/dialect/bun-sql.ts` stays the Bun production dialect and remains the
  only file importing `{ SQL } from "bun"`.
- `src/dialect/node-pg.ts` is the Node.js 24 dialect and the only file importing
  `pg`. It reuses the same Kysely `PostgresAdapter`, `PostgresCompiler`, and
  `PostgresIntrospector` as the Bun.SQL dialect.
- `src/dialect/neon/index.ts` is the `"kwiva-neon"` conditional entry. It
  exports the public data surface without importing `bun-sql.ts`.

```json
"exports": {
  ".": {
    "kwiva-neon": "./src/dialect/neon/index.ts",
    "bun": "./src/index.ts",
    "types": "./dist/index.d.ts",
    "import": "./dist/index.js"
  }
}
```

The Neon dialect creates one `pg` Pool at module scope with a small `max`
(before isolation, typically 5), and calls the `onPool` hook so
`@kwivajs/neon/functions` can attach `attachDatabasePool`. Effective connection
count is `max` times the number of live isolates.

## Functions build pipeline

`@kwivajs/neon/build` owns a `buildNeonFunctions()` call shaped like this:

```ts
await Bun.build({
  entrypoints: ["src/bootstrap/function.ts"],
  outdir: "dist/functions",
  target: "node",
  format: "esm",
  conditions: ["kwiva-neon"],
  packages: "bundle",
  env: "disable",
  sourcemap: "external",
  splitting: false,
  define: {
    KWIVA_RUNTIME: '"neon"',
    KWIVA_APP_ROOT: JSON.stringify(appRoot),
  },
  files: {
    "<abs>/src/.kwiva/generated-manifest.ts": generatedManifestSource,
  },
});
```

Notes:

- `target: "node"` plus `format: "esm"` gives a Node 24 module with top-level
  await and a default Fetch handler.
- `conditions: ["kwiva-neon"]` resolves the `pg` dialect instead of Bun.SQL.
- `files` injects the generated config, unit, layout, and asset manifest.
- `define` replaces path and runtime constants that would otherwise depend on
  `import.meta.url` or `import.meta.main`.
- `env: "disable"` leaves every `process.env` read for the runtime.
- Node built-ins stay external; everything else is bundled so Neon's own
  esbuild step receives a self-contained module.

Before deploy, a gate asserts the bundle contains no `bun` or `bun:` specifier.
If one appears, the build fails rather than shipping an artifact that will
crash on cold start.

## Deployment ownership

`@kwivajs/neon/deploy` owns all deployment behavior:

- Generate `neon.ts` from `defineNeonProject`, emitting the
  `@neon/config/v1`-compatible schema. `@kwivajs/neon/deploy` is the sole owner
  of the Neon config import.
- Point the function `source` at `dist/functions/function.js`.
- Run migrations on `DATABASE_URL_UNPOOLED` before the new deployment is
  activated.
- Create, reset, and delete branches; pull environment values; print plan and
  status output.
- Invoke the Neon CLI or the normalized `@kwivajs/neon/sdk` client.

`@kwivajs/cli` exposes these as `kwiva neon:*` commands and nothing more:

- `kwiva neon:build` — call `@kwivajs/neon/build`, then run the bundle gate.
- `kwiva neon:status` — show configured services and branch state.
- `kwiva neon:deploy:plan` — show the planned service and function changes.
- `kwiva neon:deploy` — build, migrate, and apply the `neon.ts` plan.
- `kwiva neon:migrate --branch NAME` — run migrations on the direct URL.
- `kwiva neon:branch:create NAME [--from BRANCH]`
- `kwiva neon:branch:reset NAME [--from BRANCH]`
- `kwiva neon:branch:delete NAME`
- `kwiva neon:env:pull BRANCH`

Generated `neon.ts` follows this shape:

```ts
import { defineNeonProject } from "@kwivajs/neon/deploy";

export default defineNeonProject({
  functions: {
    todo: {
      name: "Todo app",
      source: "./dist/functions/function.js",
    },
  },
  postgres: true,
  branches: {
    root: { protected: true },
    preview: { enabled: true, functions: true, cleanup: true },
  },
});
```

`defineNeonProject` is the Kwiva-owned factory required by ADR-0009. It maps to
the `@neon/config/v1` schema that `neon dev` and `neon deploy` read. The slug is
permanent and must match `^[a-z0-9]{1,20}$`.

## Architecture principles

- App code imports only `@kwivajs/*`. Generated `neon.ts` imports
  `@kwivajs/neon/deploy`, never a Neon engine directly.
- One engine has one wrapper package. All Neon engines live in `packages/neon`;
  `pg` lives in `packages/data`. Both get an engine-seal entry.
- Every app-facing construct ships as a `defineX` factory with a matching
  `make:` generator. This includes `defineNeonFunction` and `defineNeonProject`.
- The `@kwivajs/*` dependency graph stays acyclic. `@kwivajs/cli` remains a leaf.
- The app composition root passes Neon adapters into provider-agnostic Kwiva
  packages instead of making those packages depend on Neon internals.
- The model IR stays frozen and additive-only.
- Neon-specific defaults are opt-in. Generic Postgres behavior remains the
  fallback.
- Public exports are additive. `test/functionality/barrel-surface.snapshot.json`
  never removes entries.
- Function and file budgets stay within `size-budget.test.ts`; refactor code
  instead of raising baselines.
- The production artifact must contain no Bun runtime dependency.

## Phase N0 — ADR and boundary decisions

**Goal:** Record the engine and policy decisions before adding code.

Add these ADRs or amendments:

1. **ADR — `@kwivajs/neon` package** — create a public provider package at
   `0.0.1`; define its subpaths and make it the sole Neon engine owner.
2. **ADR — dual runtime and build target** — Bun is the development runtime;
   a Bun-bundled Node.js 24 Fetch handler is the production runtime hosted by
   Neon Functions. `@kwivajs/neon` owns the build and deploy path.
3. **ADR amendment to ADR-0010** — add `directUrl` to `DatabaseConfig` and add
   `pg` as a second `@kwivajs/data` dialect. Neon stays Postgres over TCP.
4. **ADR — Functions boundary** — the full Kwiva HTTP app runs in a Neon
   Function; `@kwivajs/jobs` remains the durable queue. Functions may enqueue
   jobs and use `waitUntil` for short follow-up work.
5. **ADR — Neon config and deployment boundary** — `defineNeonProject` lives in
   `@kwivajs/neon/deploy`; `kwiva make:neon` generates `neon.ts` through that
   subpath. App code imports only `@kwivajs/*`.
6. **ADR — generated manifest** — build-time codegen replaces runtime disk
   discovery in the Functions bundle. The manifest is not a source file users
   edit.
7. **ADR — Neon Management SDK ownership** — `@neon/sdk` is imported only by
   `@kwivajs/neon/sdk`; `@kwivajs/cli` depends on that subpath.
8. **ADR — Realtime adapter** — Neon Realtime is opt-in, owned by
   `@kwivajs/neon/realtime`, and carries explicit beta, region, and replication
   warnings.
9. **ADR — Object Storage driver** — the S3-compatible Neon Storage driver
   lives only in `@kwivajs/neon/storage`; `@kwivajs/storage` consumes it through a
   structural disk contract.
10. **ADR — Auth coexistence** — Managed Better Auth coexists by default.
    Replacing Kwiva auth requires a separate migration plan.
11. **ADR — Data API transport** — the Data API is an optional browser or edge
    read transport, never the default replacement for the typed Eden client.
12. **ADR — MCP boundary** — Neon MCP configuration is development-only and
    never part of a production `@kwivajs/mcp` surface.

**Exit criteria**

- Every new engine has one named owner package.
- Every policy decision has an ADR link from this document.
- `@kwivajs/neon` has an approved package ADR before scaffolding.
- No model IR change is proposed.
- R3 remains deferred and ADR-gated.

## Phase N1 — Provider package, data path, and environment

**Goal:** Make the full app run on Node.js 24 against Neon Postgres without
leaking Bun into the bundle.

### Changes

Scaffold `packages/neon`:

- Add `package.json` with `name: "@kwivajs/neon"` and `version: "0.0.1"`.
- Add `src/index.ts` for `defineNeon`, `createNeonProvider`, and
  `neonDatabaseConfig`.
- Add subpath folders for `build`, `deploy`, `sdk`, `realtime`, `storage`,
  `functions`, `data-api`, `ai`, and `mcp`.
- Add `index.ts` to every folder for the folder-convention gate.
- Add a `minor` changeset that publishes the new package.

Update `packages/data/src/dialect/config.ts`:

```ts
export interface DatabaseConfig {
  driver: "pglite" | "postgres";
  dataDir?: string;
  url?: string;
  directUrl?: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
  pool?: PoolConfig;
}
```

Keep the driver union unchanged. Add `src/dialect/node-pg.ts` as described in
the database contract section.

Update `packages/data/src/dialect/kysely.ts`:

- Resolve pooled and direct URLs from config and environment.
- Select the Bun.SQL or `pg` dialect from the resolved runtime.
- Use pooled connections for normal application traffic.
- Use direct connections for migrations, DDL, `CREATE INDEX CONCURRENTLY`,
  `LISTEN` and `NOTIFY`, temp tables, and long-running admin work.
- Preserve `transaction()` and ambient transaction reuse across both dialects.
- Map Neon and Postgres error codes through the existing Kwiva error mapping.
- Close the active pool cleanly in `closeDatabase()`.

### Environment mapping

| Neon-injected variable                                                            | Kwiva use                                |
| --------------------------------------------------------------------------------- | ---------------------------------------- |
| `DATABASE_URL`                                                                    | Pooled URL for app traffic               |
| `DATABASE_URL_UNPOOLED`                                                           | Direct URL for migrations and admin work |
| `NEON_BRANCH`                                                                     | Branch name in logs and preview identity |
| `NEON_BRANCH_ID`                                                                  | Function URL construction                |
| `NEON_FUNCTION_HOST_SUFFIX`                                                       | Function URL construction                |
| `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`                                        | Optional auth coexistence                |
| `NEON_DATA_API_URL`                                                               | Optional Data API transport              |
| `NEON_AI_GATEWAY_TOKEN`, `NEON_AI_GATEWAY_BASE_URL`                               | Deferred AI Gateway                      |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION` | Object Storage                           |

### Tests

- `neonDatabaseConfig()` returns a standard `DatabaseConfig`.
- Dialect selection from config and environment.
- Environment precedence: explicit config, then Neon variables, then `PG*`.
- Pooled versus direct URL resolution.
- TLS guard that rejects non-TLS Neon production URLs unless explicitly
  overridden.
- Error-code mapping for unique violations, foreign-key violations, and
  connection failures.
- Nested transaction behavior on both dialects.
- `attachDatabasePool` hook is called once when the `pg` pool is created.
- No live Neon call in unit tests.

### Docs and changeset

- Update `docs/framework/04-stack-decision.md`.
- Update `docs/framework/10-database.md`.
- Update `docs/framework/06-package-map.md` with `@kwivajs/neon`.
- Mark `docs/research/12-kysely-ecosystem.md` stale where it treats Neon as
  irrelevant.
- Add a new-package changeset for `@kwivajs/neon` at `0.0.1`.
- Add a `minor` changeset for `@kwivajs/data`. Include `@kwivajs/core` only if the
  shared config type changes.

**Exit criteria**

- A Kwiva app selects Neon through config and `@kwivajs/neon`.
- Application queries use pooled TCP; migrations use direct TCP.
- The Node data path has no `bun` import.
- `bun run ci` is green.

## Phase N2 — Build pipeline, `neon.ts`, and branching

**Goal:** Produce a deployable Functions artifact and make branch-based
development a first-class Kwiva workflow.

### Changes

In `@kwivajs/neon/build`:

- Add `buildNeonFunctions()` with the `Bun.build` options above.
- Generate the in-memory manifest for config, units, layouts, and assets.
- Inject `KWIVA_RUNTIME` and `KWIVA_APP_ROOT` with `define`.
- Run the no-`bun` bundle gate and fail the build on any Bun specifier.
- Emit `dist/functions/function.js` plus client assets and external sourcemaps.

In `@kwivajs/neon/deploy`:

- Add `defineNeonProject`, which emits a `neon.ts`-compatible config object.
- Add plan and status types for service and branch changes.
- Keep Neon config imports out of app code.

In `@kwivajs/neon/sdk`:

- Add `createNeonClient`.
- Normalize `@neon/sdk` results from `{ data, error }` into Kwiva errors or
  typed values.

In `@kwivajs/cli`:

- Add `kwiva make:neon`, `kwiva neon:build`, `kwiva neon:status`,
  `kwiva neon:deploy:plan`, and `kwiva neon:deploy`.
- Add the branch and migration commands listed under deployment ownership.
- Update the help output in `packages/cli/src/commands/index.ts`.
- Keep every command a thin wrapper around `@kwivajs/neon` subpaths.

In `@kwivajs/data`:

- Run `migrate`, `migrateDown`, and schema introspection on the direct URL.
- Add a branch migration workflow with an independent migration history per
  preview branch.
- Keep normal application queries on the pooled URL.

In CI docs and generators:

- Create one Neon branch per pull request or preview.
- Build the Functions artifact with `@kwivajs/neon/build` for each preview.
- Create one short-lived branch per CI test run.
- Reset branches when stable preview URLs matter.
- Delete branches after use to control cost.
- Protect the root branch.

### Gates

- Add Neon config, Neon SDK, `@neon/functions`, `@neon/env`, and `pg` to
  `test/functionality/engine-imports.test.ts` with the correct sole owners.
- Keep `@kwivajs/cli` a leaf: no package depends on it.
- Add CLI command tests with a mocked SDK and no network calls.
- Add a bundle test that loads the built artifact under Node 24 and calls
  `handler.fetch(new Request(...))`.

### Changeset

- Add a `minor` changeset for `@kwivajs/neon`.
- Add a `minor` changeset for `@kwivajs/cli`.
- Add a `minor` changeset for `@kwivajs/data` when migration behavior changes.

**Exit criteria**

- `neon.ts` declares the full app Function without app-side Neon engine imports.
- The built bundle runs on Node 24 and answers a Fetch request.
- Runtime disk discovery is absent from the bundle.
- A preview branch receives its own database, function, and environment values.
- `bun x changeset status` reports the expected minor bumps.

## Phase N3 — Realtime, events, and client settlement

**Goal:** Map Neon Realtime into Kwiva's event and client layers without making
it a default dependency.

### Service mapping

| Neon Realtime capability                | Kwiva owner and seam                                     |
| --------------------------------------- | -------------------------------------------------------- |
| Realtime SDK and adapter                | `@kwivajs/neon/realtime`                                 |
| Live query construct                    | `@kwivajs/events`                                        |
| Server-side query sealing               | `@kwivajs/neon/realtime` with a `@kwivajs/data` contract |
| Optimistic settlement by transaction id | `@kwivajs/client`                                        |
| Subscription lifecycle                  | `@kwivajs/events`                                        |

### Changes

In `@kwivajs/neon/realtime`:

- Wrap `createRealtime({ secret, db, adapter })`.
- Expose `sealQuery(...)` as the server-side authorization boundary.
- Own the Neon Realtime SDK import.
- Provide txid helpers that return `pg_current_xact_id()::text` from writes.

In `@kwivajs/events`:

- Add `defineRealtime` with a matching `make:realtime`.
- Consume the provider supplied by `@kwivajs/neon/realtime`.
- Keep Neon imports out of `@kwivajs/events`.

In `@kwivajs/data`:

- Provide a narrow Kysely adapter contract without importing the Realtime
  engine.
- Return `pg_current_xact_id()::text` from write paths that need optimistic
  settlement.
- Handle the `CamelCasePlugin` conflict. Live rows use physical column names,
  so either disable the plugin for live tables or normalize row keys in the
  wrapper.

In `@kwivajs/client`:

- Extend the R2b optimistic mutation result with an optional `txid`.
- Settle optimistic mutations by transaction id instead of by timing.
- Keep Neon imports out of `@kwivajs/client`; consume a Kwiva-shaped live-query
  contract.

### Constraints to encode in docs and tests

- Realtime is beta.
- Enabling Realtime turns on logical replication project-wide.
- Enablement suspends computes and drops active connections.
- Realtime has no Row-Level Security. Authorization belongs in sealed queries.
- Realtime is not supported with IP Allow or Private Networking.
- Supported regions at research time are `aws-ap-southeast-1`,
  `aws-eu-central-1`, `aws-us-east-1`, and `aws-us-east-2`.

### Changeset

- Add a `minor` changeset for `@kwivajs/neon`, `@kwivajs/events`,
  `@kwivajs/client`, and `@kwivajs/data`.

**Exit criteria**

- Realtime stays opt-in.
- The Neon Realtime SDK is imported only by `@kwivajs/neon/realtime`.
- Sealed queries enforce authorization without RLS.
- Optimistic mutations settle by transaction id.
- Unsupported region and networking combinations produce clear errors.
- The graph gate remains green.

## Phase N4 — Object Storage and uploads

**Goal:** Map Neon Object Storage into Kwiva's storage seam while preserving
tenancy and upload abstractions.

### Changes

In `@kwivajs/neon/storage`:

- Own the chosen S3 SDK import.
- Add a Neon-compatible disk driver.
- Consume `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`,
  `AWS_ENDPOINT_URL_S3`, and `AWS_REGION`.
- Add signed URL helpers for client uploads.
- Keep Neon credentials on the server.

In `@kwivajs/storage`:

- Consume the Neon disk driver through a structural disk contract.
- Respect `TenancyConfig.storage.scoped`.
- Support branch-aware buckets through `neon.ts` service config.

In `@kwivajs/neon/build` and `@kwivajs/neon/deploy`:

- Emit client assets to a prefix served from Object Storage or a CDN.
- Extend `neon.ts` generation with `buckets`.
- Validate that bucket names, regions, and branch policy agree.

### Gates

- Add the chosen S3 SDK to `test/functionality/engine-imports.test.ts` with
  `packages/neon` as the sole owner.
- Add storage tests with a mocked S3 client.
- Add `index.ts` for every new folder under `src`.

### Changeset

- Add a `minor` changeset for `@kwivajs/neon`.
- Add a `minor` changeset for `@kwivajs/storage`.
- Add a `minor` changeset for `@kwivajs/cli`.

**Exit criteria**

- Browser uploads use signed URLs.
- No Neon or S3 credential appears in client code.
- Bucket configuration branches with the database.
- Tenant-scoped storage paths remain enforced.

## Phase N5 — Functions as the production runtime

**Goal:** Make the full-app Functions deployment the supported production path
and keep durable work in `@kwivajs/jobs`.

### What the Function does

The Function hosts the whole Kwiva HTTP surface: SSR pages, controllers, model
auto-routes, auth, events, and the typed API. It boots once per isolate at
module scope, reuses the app instance and `pg` pool, and answers web-standard
Fetch requests through `booted.server.handle(request)`.

Neon runtime facts the implementation must respect:

- Node.js 24, microVM per isolate, 2048 MiB fixed memory.
- Multiple requests interleave on one event loop; extra isolates start under
  load.
- Module-scope state is shared within an isolate, not across isolates, and is
  lost on eviction. Keep pool `max` small and persist anything that matters in
  Postgres.
- Idle shutdown occurs with no open connections or pending `waitUntil` work.
- Neon sends SIGINT and force-stops after 5 seconds. Register a short flush
  handler; do not drain the `pg` pool manually.
- Time to first byte is 15 minutes. Heartbeat and `waitUntil` also cap at
  15 minutes.
- Account-wide default of 100 concurrent invocations; excess returns `429` with
  `Retry-After`.
- Functions cannot reach Postgres through `DATABASE_URL` when IP Allow or
  Private Networking is enabled. Function URLs are not protected by those
  controls.

### What the Function does not do

- It is not a durable queue. `@kwivajs/jobs` owns durable execution against
  Neon Postgres.
- It does not run scheduled or long-lived workers. Use Function Triggers only
  for short HTTP-invoked follow-up work, and enqueue anything that needs its
  own lifecycle.
- It does not assume its in-memory cache survives eviction.

### Changes

In `@kwivajs/neon/functions`:

- Keep `defineNeonFunction` runtime-neutral: a Fetch handler adapter with no
  dependency on the Function runtime.
- Pass `attachDatabasePool` into the `@kwivajs/data` dialect through the `onPool`
  hook. The shim is a no-op outside Neon.
- Provide a `waitUntil` wrapper that uses `@neon/functions` on Neon and is a
  no-op in Bun dev and tests.
- Provide typed `@neon/env` `parseEnv` access so app code reads validated
  branch-scoped values.
- Add idempotency-key helpers for Function-triggered work.

In `@kwivajs/jobs`:

- Use Neon Postgres as a durable queue or outbox store.
- Let Functions enqueue jobs; never let Function uptime be an execution
  guarantee.
- Require idempotency keys because eviction can replay requests.

In docs:

- State the Node.js 24 versus Bun runtime split and the build-time bridge.
- State the lifecycle, TTFB, eviction, and concurrency limits.
- Repeat that Functions are not a job queue.

### Changeset

- Add a `minor` changeset for `@kwivajs/neon`.
- Add a `minor` changeset for `@kwivajs/cli`.
- Add a `minor` changeset for `@kwivajs/jobs` when queue behavior or docs change.

**Exit criteria**

- The built Function handles the full HTTP surface, not a subset.
- The same HTTP test suite passes against Bun dev and the Node 24 artifact.
- Function-triggered jobs are durable and idempotent.
- No queue semantics depend on Function uptime.
- The ADR records the runtime split.

## Phase N6 — Auth, Data API, AI Gateway, and MCP

**Goal:** Resolve the policy-heavy services in smaller waves.

### Managed Better Auth

Kwiva already provides signed-cookie sessions, password reset, email
verification, magic links, TOTP, recovery codes, API tokens, PKCE OAuth, and
password confirmation. Managed Better Auth stores users, sessions, and OAuth
configuration in `neon_auth` and branches them with the database.

Use **coexistence** as the default:

- Keep Kwiva auth as the app-facing authority.
- Use Managed Better Auth only where a Neon-native JWT or session is required,
  such as Data API access or preview auth testing.
- Do not automatically share sessions between Kwiva and `neon_auth`.
- Require a separate ADR and migration plan before replacing Kwiva auth.

### Data API

In `@kwivajs/neon/data-api`:

- Add `createDataApiClient` for browser or edge reads.
- Keep Data API credentials and policy inputs explicit.

In `@kwivajs/client`:

- Add an optional read transport only when a concrete use case exists.
- Do not replace Eden Treaty for normal server-typed calls.
- Document that security depends on Postgres GRANTS and Row-Level Security
  policies.
- Do not combine the Data API with Realtime without an explicit policy mapping,
  because Realtime has no RLS.

### AI Gateway

In `@kwivajs/neon/ai`:

- Add `createAiGatewayClient` only after an ADR defines the Kwiva AI seam.
- Do not create a separate AI package without a use case and ADR.

### MCP

Neon recommends its MCP Server for development and testing, not production.

In `@kwivajs/neon/mcp`:

- Add development-only config helpers.
- Prefer read-only mode, project scoping, category filtering, and API key or
  OAuth controls.

In `@kwivajs/mcp`:

- Do not add Neon MCP tools to production surfaces.
- If Kwiva exposes Neon management tools, route them through SDK calls
  normalized by `@kwivajs/neon/sdk`, with explicit approval gates.

### Changesets

Add separate `minor` changesets for:

- `@kwivajs/neon` for each new subpath that lands.
- `@kwivajs/auth` for coexistence adapters or docs.
- `@kwivajs/client` for an optional Data API transport.
- `@kwivajs/mcp` for development-only tooling and docs.

**Exit criteria**

- Auth coexistence is explicit in docs and tests.
- No automatic session sharing exists.
- Data API access has an RLS and GRANTS policy.
- MCP remains development-only.
- AI Gateway has either an ADR-backed seam or a documented deferral.

## Example deployment — `todo-app-m4-m7`

This walkthrough deploys the entire example application as one Neon Function.
The commands and APIs below are proposed surfaces from phases N1 through N5.

### Topology

| Component           | Development              | Production                                   |
| ------------------- | ------------------------ | -------------------------------------------- |
| Kwiva HTTP app      | Bun, direct source       | Neon Function, Node.js 24 bundle             |
| Database            | PGLite or local Postgres | Neon branch                                  |
| Migrations          | Local direct connection  | Neon direct connection, deploy step          |
| Jobs                | In-memory/local          | Neon Postgres queue, Bun or Function enqueue |
| Static assets       | CLI dev output           | Object Storage or CDN prefix                 |
| Preview environment | Local data dir           | Neon branch with its own Function            |

### Add the dependency

In `examples/todo-app-m4-m7/package.json`:

```json
{
  "dependencies": {
    "@kwivajs/neon": "0.0.1"
  },
  "devDependencies": {
    "@kwivajs/cli": "0.1.0"
  }
}
```

### Add a Neon config section

Create `src/config/neon.ts`:

```ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  projectId: "",
  branch: "main",
  services: {
    auth: { enabled: false },
    dataApi: { enabled: false },
    aiGateway: { enabled: false },
    buckets: { enabled: false },
    preview: { realtime: { enabled: false } },
  },
  branches: {
    root: { protected: true },
    preview: { enabled: true, functions: true, cleanup: true },
  },
});
```

`NEON_PROJECT_ID` and `NEON_BRANCH` come from the deployment environment through
Core's upper-snake env override convention. Auth stays disabled because the
example already has Kwiva sessions, policies, gates, login routes, user stores,
and session stores.

### Change the database config

Replace `src/config/database.ts`:

```ts
import { defineConfig } from "@kwivajs/core";
import { neonDatabaseConfig } from "@kwivajs/neon";

export default defineConfig(
  neonDatabaseConfig({
    pooledUrl: "",
    directUrl: "",
  })
);
```

`neonDatabaseConfig()` returns a standard `DatabaseConfig` with
`driver: "postgres"`, `url` set to the pooled URL, `directUrl` set to the direct
URL, and a bounded pool. Neon injects both URLs at runtime; the values in the
file are placeholders that the runtime values override.

Do not use the direct URL for application traffic. Do not add a second pool on
top of Neon's pooled endpoint.

### Make the example server provider-aware

The composition root currently hardcodes PGLite. Extend its options:

```ts
import type { DatabaseConfig } from "@kwivajs/data";

export interface TodoServerOptions {
  dataDir?: string;
  database?: DatabaseConfig;
  config?: ConfigDefinition;
}
```

Replace the hardcoded database block with:

```ts
const database =
  options.database ??
  ({
    driver: "pglite",
    ...(options.dataDir !== undefined ? { dataDir: options.dataDir } : {}),
  } satisfies DatabaseConfig);

configureDatabase(database);
await migrate(migrations);
```

Local tests and Bun dev keep using PGLite. The Function entry supplies the Neon
config.

### Add the two entrypoints

Dev entry, `src/bootstrap/dev.ts`:

```ts
import { startTodoServer } from "./server";

if (import.meta.main) {
  const booted = await startTodoServer(3000);
  console.debug("todo-app-m4-m7 listening on port", booted.server.port);
}
```

Production entry, `src/bootstrap/function.ts`:

```ts
import { defineNeonFunction } from "@kwivajs/neon/functions";

import { createTodoServer } from "./server";

const booted = await createTodoServer();

export default defineNeonFunction({
  fetch: (request) => booted.server.handle(request),
});
```

The build replaces the dev boot block through `define`, so it never executes in
the Function bundle.

### Generate and commit `neon.ts`

```bash
bunx kwiva make:neon
bunx kwiva neon:build
```

Review the generated `neon.ts` and the bundle gate output. The function source
must point at `./dist/functions/function.js`.

### Provision and deploy

Run these commands from the example root:

```bash
bunx kwiva neon:deploy:plan
bunx kwiva neon:deploy
bunx kwiva neon:env:pull main > .env.production
```

`kwiva neon:deploy` builds the Function, runs migrations on the direct URL, and
applies the `neon.ts` plan. Review the plan output before applying it.

Retrieve the invocation URL:

```bash
npx neon functions get todo
```

Set `APP_URL` and any user-defined secrets through `neon.ts` `env` declarations
or `--env` at deploy time. Do not put secrets in the bundle.

### Deploy a preview branch

```bash
bunx kwiva neon:branch:create pr-42 --from main
bunx kwiva neon:migrate --branch pr-42
bunx kwiva neon:env:pull pr-42 > .env.preview
bunx kwiva neon:deploy
```

Clean up after the preview:

```bash
bunx kwiva neon:branch:delete pr-42
```

### Verify the deployment

Run the same HTTP suite against both runtimes:

```bash
# Bun dev
bun run dev
bun test test/http.test.ts

# Built Function on Node 24
bunx kwiva neon:build
npx neon dev
bun test test/http.test.ts
```

Then verify on the deployed branch:

- The Function answers SSR pages and `/api/todos` over Fetch.
- Reads and writes use the pooled Neon URL.
- Migrations ran through the direct URL before activation.
- Todo events still reach `@kwivajs/events` listeners.
- Jobs enqueue into the Neon-backed queue.
- The bundle contains no `bun` specifier.
- A preview branch has independent data, Function, and environment values.
- Branch cleanup removes the preview branch.

## Cross-cutting gates and verification

### Engine-seal map

| Engine                     | Sole owner                                              |
| -------------------------- | ------------------------------------------------------- |
| `@neon/config`             | `packages/neon`                                         |
| `@neon/env`                | `packages/neon`                                         |
| `@neon/functions`          | `packages/neon`                                         |
| `@neon/sdk`                | `packages/neon`                                         |
| Neon Realtime SDK          | `packages/neon`                                         |
| Chosen S3 SDK              | `packages/neon`                                         |
| `pg`                       | `packages/data`                                         |
| `@neondatabase/serverless` | `packages/neon`, only if an edge wave is approved later |

No Neon engine import may appear in another package or in app code. Other
packages may import `@kwivajs/neon` subpaths for Kwiva-shaped adapters.

### Dependency graph

- `@kwivajs/neon` depends only on `@kwivajs/core`.
- `@kwivajs/cli` depends on `@kwivajs/neon`; no package depends on `@kwivajs/cli`.
- `@kwivajs/data` does not depend on `@kwivajs/neon`.
- `@kwivajs/events`, `@kwivajs/client`, `@kwivajs/storage`, and `@kwivajs/mcp` consume
  structural adapter contracts or receive adapters from the app composition
  root.
- If a direct package dependency closes a cycle, pass the adapter from
  `src/bootstrap/` instead.

### Bundle gates

- No `bun` or `bun:` specifier in `dist/functions/function.js`.
- No runtime config or unit discovery from disk.
- No literal `DATABASE_URL` value in the bundle.
- The built module default-exports a `fetch` method.
- The artifact loads under Node 24 and answers a `Request`.

### Dual-runtime parity

The default HTTP, auth, jobs, and page tests must pass against both the Bun dev
server and the built Function on Node 24. Differences are treated as bugs, not
accepted platform quirks, unless an ADR records the exception.

### Release gates

Every wave ends with these commands:

```bash
bun run ci
bun run test
bun run typecheck
bun run lint
bun x changeset status
```

Wave-specific tests must also pass. Live Neon calls belong in an opt-in
integration suite guarded by environment variables and branch cleanup.

### Definition of done for each wave

- ADRs are merged before engine code lands.
- New public constructs have a `defineX` factory and `make:` generator.
- Engine-seal, graph, barrel, size-budget, and folder-convention gates pass.
- Barrel changes are additive only.
- Docs describe the new behavior.
- A `minor` changeset covers every changed package.
- A new-package changeset covers `@kwivajs/neon` on its first wave.
- No baseline increases appear in `size-budget.test.ts`.
- No live Neon dependency appears in the default test suite.

## Risks and mitigations

| Risk                                                     | Mitigation                                                                                                 |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Provider package becomes a god package                   | Keep it to config, env, build, deploy, and engine adapters; do not reimplement Kwiva concerns.             |
| Elysia `handle()` depends on Bun internals under Node 24 | Spike F0 before committing to the build shape; add a Node adapter behind the Neon condition if needed.     |
| Bun-only import leaks into the bundle                    | Bundle gate rejects any `bun` specifier; the `"kwiva-neon"` condition keeps `bun-sql.ts` out of the graph. |
| Generated manifest drifts from source                    | Generate during `neon:build` from the same scanners used in dev; add a parity test.                        |
| Branch-scoped env is inlined at build time               | `env: "disable"`; gate rejects a literal `DATABASE_URL` in the artifact.                                   |
| Pooled connections cannot support every admin operation  | Use direct TCP for migrations, DDL, `LISTEN` and `NOTIFY`, temp tables, and long admin tasks.              |
| Double pooling causes connection failures                | Document one pooling layer and detect known double-pooling configurations in config validation.            |
| `pg` pool leaks connections across isolates              | Keep `max` small, call `attachDatabasePool`, and rely on Neon's pooler on eviction.                        |
| Per-isolate migration races                              | Migrate in the deploy step; keep an advisory-lock guard in boot.                                           |
| Functions are evicted mid-request                        | Treat eviction as a restart; use retries, idempotency, and durable queues.                                 |
| Function uptime is treated as a queue guarantee          | Keep durable work in `@kwivajs/jobs`; require idempotency keys.                                            |
| IP Allow or Private Networking blocks Functions          | Validate project settings in `kwiva neon:deploy:plan` and fail with an actionable error.                   |
| Concurrency cap returns 429                              | Document the default limit, honor `Retry-After`, and keep pool `max` low.                                  |
| Realtime enablement affects the whole project            | Gate it behind an ADR, explicit config, and CLI warnings before enablement.                                |
| Realtime has no RLS                                      | Seal every live query on the server and filter by the authenticated Kwiva context.                         |
| `CamelCasePlugin` conflicts with live rows               | Normalize keys in the wrapper or disable the plugin for live tables.                                       |
| Managed Better Auth overlaps Kwiva identity              | Default to coexistence; require a separate ADR for replacement.                                            |
| Data API security depends on RLS and GRANTS              | Require policy review before enabling the optional transport.                                              |
| MCP can expose management operations                     | Use development-only, read-only, project-scoped configuration; never enable in production.                 |
| Preview branches accumulate cost                         | Automate cleanup and prefer reset when stable URLs matter.                                                 |
| `neon.ts` can change infrastructure                      | Add `kwiva neon:deploy:plan` review before `kwiva neon:deploy`.                                            |
| R2b work is uncommitted                                  | Land R2b changesets before starting Neon waves; keep Neon changes in separate changesets.                  |

## Production checklist coverage

The Neon docs define a production checklist. Kwiva docs and CLI validation
should cover every item:

- Use a paid plan for production workloads.
- Place the project in a nearby region that supports Functions.
- Protect the default root branch.
- Set autoscaling limits.
- Decide whether scale-to-zero is acceptable for the app's traffic shape.
- Test restart and retry behavior after eviction.
- Configure the instant restore history window.
- Schedule snapshots.
- Test restores.
- Clean up branches.
- Use pooled connections for app traffic and direct connections for migrations.
- Confirm IP Allow and Private Networking are compatible with Functions, or
  disabled for the project.
- Enable `pg_stat_statements`.
- Export metrics to Datadog, Grafana, or another OTEL-compatible platform.

## Non-goals

Do not do the following in the first Neon waves:

1. Replace `@kwivajs/jobs` with Functions.
2. Replace Kysely with `@neondatabase/serverless`.
3. Replace Kwiva auth with Managed Better Auth.
4. Expose the Neon Data API directly to browsers by default.
5. Enable Neon MCP in production.
6. Enable Realtime project-wide without explicit warning and approval.
7. Create `@kwivajs/neon` before its package ADR. After approval, do not scatter
   Neon engines into other packages.
8. Make `@kwivajs/neon` reimplement Kwiva concerns such as models, routing,
   sessions, queues, or rendering.
9. Ship a Functions artifact that still references the Bun runtime.
10. Keep a separate "Bun host + Neon backend" hybrid as the documented
    production path. Full-app Functions deployment is the target.

## Execution order

1. **N0** — ADRs and boundary decisions, including the dual-runtime ADR and the
   `@kwivajs/neon` package ADR.
2. **N1** — Scaffold `@kwivajs/neon`; add `directUrl`; add the Node `pg` dialect;
   define the env contract.
3. **N2** — Build pipeline, generated manifest, `neon.ts`, migrations, CLI, and
   CI previews.
4. **N3** — Realtime and optimistic settlement.
5. **N4** — Object Storage, signed uploads, and client assets.
6. **N5** — Full-app Functions runtime and the jobs boundary.
7. **N6** — Auth coexistence, optional Data API, AI Gateway deferral, and
   development-only MCP.
8. **Example proof** — Apply N1 through N5 to `examples/todo-app-m4-m7` and
   verify the walkthrough in this document, including dual-runtime parity.

Each wave ships as its own `minor` changeset and stays separate from the R2b
changesets. Update this document at the end of each wave with links to the
ADRs, changesets, and implementation commits.

## Open decisions

Confirm these boundaries before implementation:

1. **Auth** — use coexistence before starting N6. Kwiva remains the app-facing
   authority, and Managed Better Auth is used only where a Neon-native JWT or
   session is required.
2. **Elysia on Node 24** — resolve spike F0 before N2. If Elysia's `handle()`
   needs Bun internals, add the Node adapter behind the `"kwiva-neon"`
   condition and record the decision in an ADR amendment.
