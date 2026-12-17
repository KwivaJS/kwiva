# Cloudflare platform integration plan

This plan is for framework maintainers adding Cloudflare deployment support to
Kwiva. It describes what you build, which Kwiva package owns each Cloudflare
capability, and how you verify each wave.

The target shape is one Kwiva application running in two modes from the same
source tree:

- **Development:** Bun runs the source directly. `bun run dev` boots through
  the shared boot seam with PGLite or a local Postgres, the Bun.SQL dialect, and
  `import.meta.main`.
- **Production:** Bun's bundler compiles that same source into a single ESM
  module that Cloudflare Workers hosts. Hyperdrive supplies pooled Postgres
  access, Workers Static Assets serves the client bundle, and branch previews
  get their own bindings.

`@kwivajs/cloudflare` owns both sides of the production path: it builds the Worker
bundle and generates/deploys the Wrangler configuration. `@kwivajs/cli` exposes
thin `kwiva cloudflare:*` commands that delegate to that package.

This document mirrors `docs/integrations/neon.md`. The two providers share the
`@kwivajs/data` dialect seam but do not share a runtime: Neon Functions are Node.js
24, while Cloudflare Workers are V8 isolates with Node APIs supplied by
`nodejs_compat`.

## Scope and non-scope

**In scope**

- The `@kwivajs/cloudflare` provider package and its subpath exports.
- The dual-runtime build target: Bun dev source and a Bun-bundled Worker module
  for production.
- A third `@kwivajs/data` dialect for Hyperdrive with per-request `pg` clients.
- Binding-aware configuration, lazy boot, and the generated manifest.
- Wrangler config generation, migrations, Workers Static Assets, previews, and
  CI workflows.
- Cloudflare Queues and Workflows as durable-work adapters behind
  `@kwivajs/jobs`.
- R2 through the existing `@kwivajs/storage` `s3` disk (ADR-0018).
- Cache/KV and search behavior under Workers (ADR-0019, ADR-0020).
- CLI commands, ADRs, engine-seal entries, graph checks, barrel snapshots,
  tests, changesets, and framework docs.
- A concrete full-app deployment walkthrough for `examples/todo-app-m4-m7`.

**Out of scope**

- Replacing `@kwivajs/jobs` with Worker lifetime or `ctx.waitUntil`. Workers are
  not a durable queue.
- Replacing Kysely with a Cloudflare-native ORM. Postgres FTS stays in
  `@kwivajs/data` (ADR-0020).
- A new storage engine. R2 is S3-compatible and uses the sealed `files-sdk`
  `s3` adapter in `@kwivajs/storage` (ADR-0018).
- A new cache/KV engine in the first waves. Keyv stays sealed in `@kwivajs/core`
  (ADR-0019).
- Replacing Kwiva auth with Cloudflare Access. Access is preview protection
  only.
- Workers KV, D1, Vectorize, Workers AI, AI Gateway, and Cloudflare management
  MCP in production. Each needs its own ADR.
- Committing or publishing any of this work.

| Field                  | Value                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| Status                 | Proposed                                                                                                        |
| Research date          | 2026-11-17                                                                                                      |
| Source of truth        | `https://developers.cloudflare.com/workers/llms.txt`, linked Cloudflare docs, `https://bun.com/docs/bundler.md` |
| Related execution plan | `docs/r1-r2-r3.md`                                                                                              |
| Related provider plan  | `docs/integrations/neon.md`                                                                                     |
| Sequence               | After the Neon N0–N2 data dialect seam is settled                                                               |
| Gate model             | ADR-gated, like the R3 new-engine track                                                                         |

## Source basis

This plan uses Cloudflare's own documentation and Bun's bundler reference:

- [Bun bundler](https://bun.com/docs/bundler.md)
- [Cloudflare Workers documentation index](https://developers.cloudflare.com/workers/llms.txt)
- [Fetch handler](https://developers.cloudflare.com/workers/runtime-apis/handlers/fetch/)
- [Context (`ctx`)](https://developers.cloudflare.com/workers/runtime-apis/context/)
- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Node.js compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/)
- [`process` in Workers](https://developers.cloudflare.com/workers/runtime-apis/nodejs/process/)
- [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/)
- [Static assets configuration and bindings](https://developers.cloudflare.com/workers/static-assets/binding/)
- [Workers Previews](https://developers.cloudflare.com/workers/previews/)
- [Get started with Hyperdrive / connect to Postgres](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/)
- [How Hyperdrive works](https://developers.cloudflare.com/hyperdrive/concepts/how-hyperdrive-works/)
- [Cloudflare Queues](https://developers.cloudflare.com/queues/configuration/javascript-apis/)
- [Cloudflare Workflows](https://developers.cloudflare.com/workflows/)
- [Durable Objects](https://developers.cloudflare.com/durable-objects/api/)
- [R2 Worker API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
- [ADR-0018 — files-sdk storage](adr/ADR-0018-storage-files-sdk.md)
- [ADR-0019 — Core cache and KV (Keyv)](adr/ADR-0019-core-cache-and-kv.md)
- [ADR-0020 — Postgres FTS search](adr/ADR-0020-search-postgres-fts.md)
- [ADR-0021 — MCP v2 engine](adr/ADR-0021-mcp-v2-engine.md)
- [ADR-0024 — shared boot seam](adr/ADR-0024-shared-boot-seam.md)
- [ADR-0025 — numbering registry](adr/ADR-0025-adr-numbering-registry.md)

## What Cloudflare is

Cloudflare Workers run JavaScript in V8 isolates across a global network.
Incoming HTTP requests are delivered to a `fetch(request, env, ctx)` handler.
The platform around the Worker provides more than a host:

- **Workers** — web-standard `Request`/`Response` execution with `nodejs_compat`
  supplying a subset of Node.js APIs.
- **Hyperdrive** — connection setup near the Worker, connection pooling near the
  database, and optional read-query caching. It accepts existing Postgres
  drivers such as `pg`, `postgres`, and Kysely.
- **Workers Static Assets** — a first-class asset collection attached to the
  Worker, with an `ASSETS` binding and `run_worker_first` routing.
- **Queues** — at-least-once message delivery with retries and a separate
  consumer handler.
- **Workflows** — durable multi-step execution with automatic retries, sleeps,
  and `waitForEvent`.
- **Durable Objects** — strongly consistent, globally addressable state with
  WebSocket support.
- **R2** — S3-compatible object storage with zero egress fees.
- **Bindings** — typed `env` entries for secrets, text variables, Hyperdrive,
  R2, Queues, Durable Objects, Workflows, and service bindings.
- **Previews and versions** — per-branch Worker copies, version URLs, gradual
  deployments, and rollbacks.

## Why this is platform integration

Kwiva already seals Elysia, Kysely, PGLite, Bun.SQL, files-sdk, Keyv, and the
MCP server behind `@kwivajs/*` packages. The work is mapping Cloudflare services
to those seams without leaking Cloudflare engines into app code.

| Cloudflare capability     | Kwiva owner and seam                                                  |
| ------------------------- | --------------------------------------------------------------------- |
| Hyperdrive → Postgres     | `@kwivajs/data` dialect; `@kwivajs/cloudflare` config helpers         |
| Worker build and deploy   | `@kwivajs/cloudflare/build`, `@kwivajs/cloudflare/deploy`             |
| Bindings → config         | `@kwivajs/cloudflare/worker` → `@kwivajs/core` config                 |
| Static assets             | `@kwivajs/cloudflare/build` output → Wrangler `assets`                |
| Queues / Workflows        | `@kwivajs/cloudflare/queues`, `/workflows` → `@kwivajs/jobs` contract |
| R2                        | `@kwivajs/storage` `s3` disk configured by `@kwivajs/cloudflare`      |
| Cache / KV                | `@kwivajs/core` Keyv drivers; Workers KV deferred                     |
| Postgres FTS              | `@kwivajs/data` unchanged (ADR-0020)                                  |
| Kwiva MCP surface         | `@kwivajs/mcp` unchanged, runs inside the Worker (ADR-0021)           |
| Cloudflare management MCP | `@kwivajs/cloudflare/mcp`, development-only                           |
| Management API            | `@kwivajs/cloudflare/sdk`                                             |

One provider package gives one engine-seal owner, one config surface, and one
place for `defineCloudflare`, `defineCloudflareProject`, `defineCloudflareWorker`,
and their `make:` generators.

## Runtime and deployment shape

### Development

`bun run dev` executes Kwiva source directly on Bun:

- `src/bootstrap/dev.ts` boots through `import.meta.main`.
- The shared boot seam `@kwivajs/testing/boot` (`bootAppFromRoot`, ADR-0024)
  orchestrates config, database, discovery, and app assembly.
- The Bun.SQL dialect talks to PGLite or local Postgres.
- No Worker bundle and no Cloudflare account are required.

### Production

`@kwivajs/cloudflare` compiles the same source into a Worker:

1. `@kwivajs/cloudflare/build` calls `Bun.build()` with `target: "browser"` and
   `format: "esm"`, producing a self-contained ESM module whose default export
   is a Worker Fetch handler.
2. `@kwivajs/cloudflare/deploy` generates `wrangler.jsonc`, runs migrations over a
   direct Postgres connection, and calls Wrangler to upload and deploy.
3. Cloudflare hosts the module in an isolate. Hyperdrive, R2, Queues, and other
   bindings are injected per environment at runtime.

The prod entry is intentionally thin:

```ts
// src/bootstrap/worker.ts
import { defineCloudflareWorker } from "@kwivajs/cloudflare/worker";

import { createTodoServer } from "./server";

// No top-level await: global scope must finish within 1 second.
let bootPromise:
  Promise<Awaited<ReturnType<typeof createTodoServer>>> | undefined;

function getBootedApp() {
  bootPromise ??= createTodoServer();
  return bootPromise;
}

export default defineCloudflareWorker({
  fetch: (request, env, ctx) =>
    getBootedApp().then((booted) =>
      booted.server.handle(request, { env, ctx })
    ),
});
```

The boot is memoized per isolate, not per request. It happens on the first
request, so it is bounded by the request CPU budget rather than the 1-second
startup budget.

### Why Bun's bundler can do this

Bun's bundler supports `target: "browser"`, which prioritizes the `"browser"`
export condition and emits web-standard ESM. `format: "esm"` supports top-level
`await` and `import.meta`, and `conditions` adds custom package-export
conditions. Two constraints define the build:

- There is no Bun `"worker"` target. `"browser"` is the closest match to
  workerd's web-standard environment.
- Bun does not shim the `Bun` global or `bun:*` modules for non-Bun targets.
  Every Bun-only import must be out of the Worker module graph.

Bun also provides the two levers that enforce that:

- `conditions: ["kwiva-cloudflare"]` selects Cloudflare-specific package
  exports, so `@kwivajs/data` resolves the Hyperdrive dialect instead of the
  Bun.SQL dialect.
- `files` injects a generated in-memory manifest, so runtime disk discovery is
  not needed inside the deployed Worker.

`env: "disable"` is mandatory. Bindings and secrets are resolved by the runtime;
inlining them at build time would be both wrong and a credential leak.

### Workers are the HTTP runtime, not the queue

The full Kwiva HTTP surface runs in the Worker: SSR pages, controllers, model
auto-routes, auth, events, the typed API, and the Kwiva MCP `/mcp` mount.
Durable work stays in `@kwivajs/jobs`, with Queues or Workflows adapters where
native durability is wanted. A Worker may enqueue a job or run short
`ctx.waitUntil` follow-up work, but no queue guarantee depends on Worker
uptime. Isolates are evicted; treat that as a process restart.

## Runtime seam audit

Every row is a place where "works on Bun" does not automatically mean "works in
a Worker". Each fix is a tracked change in the phases below.

| Seam              | Bun dev today                                   | Cloudflare Workers                                                                   | Fix                                                                                                                        |
| ----------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Entrypoint        | `import.meta.main` → dev server                 | `fetch(request, env, ctx)` export                                                    | Add `src/bootstrap/worker.ts`; eliminate the dev block via `define`                                                        |
| Startup           | Immediate                                       | Global scope must finish in 1 second                                                 | Lazy, memoized boot; no top-level `await boot()`; keep schema generation at build time                                     |
| DB driver         | `bun-sql.ts` imports `{ SQL } from "bun"`       | Hard failure: `bun` cannot resolve                                                   | Add sealed `cloudflare-hyperdrive` dialect in `@kwivajs/data`; exclude `bun-sql.ts` via the `"kwiva-cloudflare"` condition |
| Pool lifecycle    | Bun.SQL owns pool                               | Hyperdrive owns the pool; transaction mode                                           | No module-scope `pg` Pool. Create a `pg` Client per request/transaction from `env.HYPERDRIVE.connectionString`             |
| Transaction state | Session state persists                          | `SET` applies per transaction; session advisory locks unsupported                    | Use `pg_advisory_xact_lock`; detect session-level locks in tests; document constraint                                      |
| Read-after-write  | Direct reads                                    | Hyperdrive read cache does not invalidate on writes                                  | Two bindings: cached `HYPERDRIVE` and cache-disabled `HYPERDRIVE_FRESH`                                                    |
| Config loader     | `loadConfig("src/config", APP_ROOT)` reads disk | `process.cwd()` is `/bundle`; no source tree                                         | Generate a virtual config module with `Bun.build({ files })`; extend the shared boot seam with a manifest option           |
| App discovery     | `assembleApp(app, APP_ROOT)` scans `src/`       | Same problem                                                                         | Bake units/layouts/assets into the generated manifest                                                                      |
| `APP_ROOT`        | Derived from `import.meta.url`                  | Resolves relative to the bundle                                                      | Inject a literal with `define`; never derive it from `import.meta.url` in prod                                             |
| Bindings          | `.env` → `process.env`                          | Objects arrive on `env`; text/secrets may mirror into `process.env`                  | `createWorkerEnv(env)` maps bindings into Kwiva config; never replace `process.env` wholesale                              |
| HTTP server       | `new Elysia()`, `elysia.listen()`               | Only `handle()` is web-standard                                                      | Call `server.handle(request)` in the handler; spike C0 verifies Elysia under workerd                                       |
| `afterResponse`   | `AsyncLocalStorage` seam                        | `ctx.waitUntil`, 30-second cap                                                       | Wire the existing seam to `ctx.waitUntil`; overflow to Queues                                                              |
| Migrations        | `await migrate()` on boot                       | No privileged DDL session in an isolate                                              | Run migrations in the deploy step over a direct connection                                                                 |
| Memory            | Bun heap                                        | 128 MB per isolate                                                                   | Stream bodies, avoid buffering, Zod ≥4.5.0, profile memory                                                                 |
| Concurrency       | Local pool                                      | 6 simultaneous connections waiting for headers; 10k subrequests on Paid              | Bound per-request clients; document limits; honor `Retry-After` where applicable                                           |
| CPU / duration    | No isolation                                    | CPU 30 s default on Paid (up to 5 min); no HTTP wall limit while client is connected | Keep CPU work bounded; offload long work to Queues/Workflows                                                               |
| WebSocket / SSE   | Elysia native                                   | WebSockets supported; DO hub needed for fan-out                                      | Phase C5; not in the first ship                                                                                            |
| Static assets     | CLI writes browser bundle to disk               | `assets.directory`, `ASSETS` binding, `run_worker_first`                             | Emit client bundle to `public/`; SSR routes run Worker first                                                               |
| Cache / KV        | Keyv memory or sqlite                           | Per-isolate memory, or `@keyv/postgres` over Hyperdrive                              | First wave uses memory or Postgres; Workers KV needs an ADR amendment to ADR-0019                                          |
| Search            | Postgres FTS in `@kwivajs/data`                 | Same SQL over Hyperdrive                                                             | Keep the engine in `@kwivajs/data`; use `HYPERDRIVE_FRESH` for search-after-write                                          |
| MCP               | `@kwivajs/mcp` HTTP mount                       | Same per-request stateless `json` handler                                            | Keep `/mcp` in the Worker; Cloudflare management MCP stays dev-only                                                        |
| Lifecycle         | SIGINT stops Bun server                         | Isolate eviction; runtime updates drain up to 20 min                                 | Idempotency keys, Postgres/Queue persistence, no in-memory guarantees                                                      |

## Package decision — `@kwivajs/cloudflare`

Create a separate public package named `@kwivajs/cloudflare`, starting at version
`0.0.1`.

Dependency direction:

```text
@kwivajs/core  ←  @kwivajs/cloudflare  ←  @kwivajs/cli  ←  example app
```

- `@kwivajs/cloudflare` depends only on `@kwivajs/core`.
- `@kwivajs/cli` depends on `@kwivajs/cloudflare`; commands are thin wrappers.
- No package depends on `@kwivajs/cli`.
- `@kwivajs/data` does not depend on `@kwivajs/cloudflare`.
- Existing M11 packages keep their engines: `@kwivajs/storage` owns files-sdk
  (ADR-0018), `@kwivajs/core` owns Keyv (ADR-0019), `@kwivajs/data` owns Kysely and
  Postgres FTS (ADR-0020), `@kwivajs/mcp` owns the MCP server (ADR-0021).

### Subpath exports

| Subpath                         | Responsibility                                                                                     | Engine                           |
| ------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------- |
| `@kwivajs/cloudflare`           | `defineCloudflare`, `createCloudflareProvider`, `cloudflareDatabaseConfig`, R2 disk config helpers | none                             |
| `@kwivajs/cloudflare/build`     | `buildCloudflareWorker`, generated manifest, bundle and startup gates                              | none                             |
| `@kwivajs/cloudflare/deploy`    | `defineCloudflareProject`, Wrangler config generation, migrations, previews                        | Wrangler CLI                     |
| `@kwivajs/cloudflare/worker`    | `defineCloudflareWorker`, `createWorkerEnv`, `waitUntil` bridge, lazy boot                         | `cloudflare:workers`             |
| `@kwivajs/cloudflare/sdk`       | `createCloudflareClient` with normalized results                                                   | Cloudflare Management API client |
| `@kwivajs/cloudflare/queues`    | Queue producer/consumer adapter behind the `@kwivajs/jobs` contract                                | Workers Queues bindings          |
| `@kwivajs/cloudflare/workflows` | Durable step adapter behind the `@kwivajs/jobs` contract                                           | Workflows bindings               |
| `@kwivajs/cloudflare/realtime`  | Durable Object WebSocket hub and txid settlement helpers                                           | `cloudflare:workers`             |
| `@kwivajs/cloudflare/mcp`       | Development-only Cloudflare management MCP config                                                  | none                             |
| `@kwivajs/cloudflare/ai`        | Workers AI / AI Gateway client, deferred by ADR                                                    | `fetch`                          |

Subpaths keep engine loading narrow. An app that only uses Hyperdrive does not
load the Queue, Workflow, R2, or AI helpers.

`@kwivajs/cloudflare/build` and `@kwivajs/cloudflare/deploy` are the only
package-owned path to production. `@kwivajs/cli` does not implement build or
deploy logic itself.

### Database contract

`cloudflareDatabaseConfig()` returns a standard `DatabaseConfig`:

```ts
{
  driver: "postgres",
  url: "",          // runtime value comes from env.HYPERDRIVE
  directUrl: "",    // deploy-time migrations only
  pool: { max: 1 }, // per-request client; Hyperdrive owns the real pool
}
```

`directUrl` is the additive field from the Neon plan. The running app uses
Hyperdrive; migrations use a direct connection in the deploy step. Do not add a
second connection pool on top of Hyperdrive.

For the Worker runtime, `@kwivajs/data` gains a third sealed dialect:

- `src/dialect/bun-sql.ts` stays the Bun production dialect and remains the
  only file importing `{ SQL } from "bun"`.
- `src/dialect/node-pg.ts` stays the Node/Neon dialect and owns the
  module-scope Pool.
- `src/dialect/cloudflare-hyperdrive.ts` is the Worker dialect and the only
  Worker-side file importing `pg`. It creates a `Client` per request and never
  creates a Pool.
- `src/dialect/cloudflare/index.ts` is the `"kwiva-cloudflare"` conditional
  entry. It exports the public data surface without importing `bun-sql.ts`.

```json
"exports": {
  ".": {
    "kwiva-cloudflare": "./src/dialect/cloudflare/index.ts",
    "kwiva-neon": "./src/dialect/neon/index.ts",
    "bun": "./src/index.ts",
    "types": "./dist/index.d.ts",
    "import": "./dist/index.js"
  }
}
```

Minimum versions from Cloudflare's docs: `pg@8.16.3`, `postgres@3.4.5`,
`Kysely@0.26.3`. Requires `nodejs_compat` and a compatibility date of at least
`2024-09-23`; this plan uses `2026-11-17`.

## Cache, KV, search, storage, and MCP under Workers

These M11 capabilities already exist and must keep their owners.

### Cache and KV (ADR-0019)

Keyv stays sealed in `@kwivajs/core`. In the first waves:

- `cache.driver: "memory"` is the default. Entries are per-isolate and are not
  a shared cache; document that explicitly.
- `cache.driver: "postgres"` (via `@keyv/postgres`) or `kv.driver: "postgres"`
  can use Hyperdrive for shared, persistent state. This is opt-in.
- Workers KV is **not** wired in the first waves. A Keyv Workers-KV adapter
  would live in the sole Keyv-importing file in `@kwivajs/core`, which needs an
  ADR-0019 amendment and a `cloudflare:workers` binding bridge.

`cache.wrap(..., { swr: true })` already targets `ctx.waitUntil` as its
background refresh path; the Worker adapter supplies it.

### Search (ADR-0020)

Postgres FTS stays in `@kwivajs/data`. `tsvector` columns, GIN indexes,
`websearch_to_tsquery`, `ts_rank`, and `ts_headline` all work over Hyperdrive.
Search queries are read-only, so the cached Hyperdrive binding is acceptable
for normal reads. Search immediately after a write must use the cache-disabled
binding, or accept the documented staleness window.

### Storage (ADR-0018)

No new S3 engine. `@kwivajs/cloudflare` provides a config helper that maps R2
credentials and endpoint to the existing `files-sdk` `s3` adapter in
`@kwivajs/storage`:

```ts
import { defineConfig } from "@kwivajs/core";
import { r2DiskConfig } from "@kwivajs/cloudflare";

export default defineConfig({
  default: "uploads",
  disks: {
    uploads: r2DiskConfig({
      bucket: "todo-uploads",
      // endpoint, accessKeyId, secretAccessKey, region from bindings
    }),
  },
});
```

Tenant prefixing, `signedUploadUrl`, expiry validation, and `useUpload` continue
to work unchanged. Credentials stay on the server.

### MCP (ADR-0021)

Kwiva's own MCP surface is part of the full HTTP app and runs in the Worker.
The MCP v2 handler is already per-request, stateless, and pinned to `json`
response mode, which fits Worker execution. `defineMcpTool` tools in
`src/app/mcp/tools/` remain discovered by `defineApp`. No Cloudflare engine is
involved.

The separate **Cloudflare management MCP server** is development-only. Never
expose Cloudflare account-management tools in a production `@kwivajs/mcp`
surface.

## Worker build pipeline

`@kwivajs/cloudflare/build` owns a `buildCloudflareWorker()` call shaped like
this:

```ts
await Bun.build({
  entrypoints: ["src/bootstrap/worker.ts"],
  outdir: "dist/worker",
  target: "browser",
  format: "esm",
  conditions: ["kwiva-cloudflare"],
  packages: "bundle",
  env: "disable",
  sourcemap: "external",
  splitting: false,
  define: {
    KWIVA_RUNTIME: '"cloudflare"',
    KWIVA_APP_ROOT: JSON.stringify(appRoot),
  },
  files: {
    "<abs>/src/.kwiva/generated-manifest.ts": generatedManifestSource,
  },
});
```

Client assets are a second build:

```ts
await Bun.build({
  entrypoints: ["src/ui/entry.tsx"],
  outdir: "public",
  target: "browser",
  format: "esm",
  splitting: true,
  publicPath: "/assets/",
});
```

Notes:

- `target: "browser"` plus `format: "esm"` gives a web-standard module with a
  default Fetch handler. Bun has no `"worker"` target.
- `conditions: ["kwiva-cloudflare"]` resolves the Hyperdrive dialect instead
  of Bun.SQL.
- `files` injects the generated config, unit, layout, and asset manifest.
- `define` replaces path and runtime constants that would otherwise depend on
  `import.meta.url` or `import.meta.main`.
- `env: "disable"` leaves bindings and secrets for the runtime.
- Node built-ins are provided by `nodejs_compat`; whether to leave `node:*`
  external or let Bun resolve them is a C0 spike.
- Worker size must stay under 64 MiB uncompressed, and `wrangler check startup`
  must stay under 1 second.

Before deploy, a gate asserts the bundle contains no `bun` or `bun:` specifier,
no disk discovery, and no literal connection string. If one appears, the build
fails rather than shipping an artifact that will crash on cold start.

## Deployment ownership

`@kwivajs/cloudflare/deploy` owns all deployment behavior:

- Generate `wrangler.jsonc` from `defineCloudflareProject`.
- Emit the compatibility date, `nodejs_compat`, Hyperdrive bindings, assets
  config, Queue/Workflow bindings, and environment variables.
- Run migrations on the direct URL before the new Worker version is activated.
- Create, configure, and delete preview environments.
- Invoke Wrangler: `wrangler deploy`, `wrangler versions upload`,
  `wrangler deploy --env <name>`, `wrangler dev`, `wrangler types`, and
  `wrangler check startup`.

`@kwivajs/cli` exposes these as `kwiva cloudflare:*` commands and nothing more:

- `kwiva make:cloudflare` — generate `wrangler.jsonc`.
- `kwiva cloudflare:build` — build Worker and assets, then run the gates.
- `kwiva cloudflare:status` — show configured bindings and environments.
- `kwiva cloudflare:deploy:plan` — show the planned config and binding changes.
- `kwiva cloudflare:deploy` — build, migrate, and deploy.
- `kwiva cloudflare:migrate` — run migrations on the direct connection.
- `kwiva cloudflare:preview:create NAME`
- `kwiva cloudflare:preview:delete NAME`
- `kwiva cloudflare:env:pull ENV`

Generated `wrangler.jsonc` follows this shape:

```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "todo-app-m4-m7",
  "main": "./dist/worker/worker.js",
  "compatibility_date": "2026-11-17",
  "compatibility_flags": ["nodejs_compat"],
  "upload_source_maps": true,
  "assets": {
    "directory": "./public/",
    "binding": "ASSETS",
    "run_worker_first": ["/api/*", "!/api/health"],
  },
  "hyperdrive": [
    { "binding": "HYPERDRIVE", "id": "<pooled-id>" },
    { "binding": "HYPERDRIVE_FRESH", "id": "<cache-disabled-id>" },
  ],
  "queues": {
    "producers": [{ "binding": "KWIVA_JOBS", "queue": "<queue-id>" }],
  },
  "vars": {
    "APP_URL": "https://todo.example.com",
  },
}
```

`defineCloudflareProject` is the Kwiva-owned factory required by ADR-0009. It
maps to the Wrangler schema that `wrangler deploy` reads. `@kwivajs/cli` never
imports Wrangler directly.

### Previews

Use Worker Previews or Wrangler environments per pull request:

- Each preview gets its own Worker version and URL.
- Each preview points at a dedicated Hyperdrive config and preview database or
  schema.
- Secrets are scoped to the preview environment; never share production
  credentials.
- Protect previews with Cloudflare Access where needed.
- Delete the preview Worker, bindings, and test database after use.

Preview resource isolation is not uniform across binding types. The docs and
CLI plan output must state which resources are shared and which are isolated.

## Architecture principles

- App code imports only `@kwivajs/*`. Generated config imports Kwiva factories,
  never a Cloudflare engine directly.
- One engine has one wrapper package. Cloudflare engines live in
  `packages/cloudflare`; `pg` lives in `packages/data`; files-sdk stays in
  `packages/storage`; Keyv stays in `packages/core`; the MCP server stays in
  `packages/mcp`.
- Every app-facing construct ships as a `defineX` factory with a matching
  `make:` generator, including `defineCloudflareWorker` and
  `defineCloudflareProject`.
- The `@kwivajs/*` dependency graph stays acyclic. `@kwivajs/cli` remains a leaf.
- The shared boot seam from ADR-0024 stays the single orchestration source.
  This plan adds an additive manifest option rather than a second boot path.
- The model IR stays frozen and additive-only.
- Public exports are additive. `test/functionality/barrel-surface.snapshot.json`
  never removes entries.
- Function and file budgets stay within `size-budget.test.ts`; refactor code
  instead of raising baselines.
- The production artifact must contain no Bun runtime dependency.

## ADRs required before implementation

ADR-0001 through ADR-0024 are accepted. ADR-0025 is the numbering registry
(`docs/framework/adr/ADR-0025-adr-numbering-registry.md`). This plan owns the
reserved block ADR-0026 through ADR-0038; do not claim numbers outside it.

1. **ADR-0026 — `@kwivajs/cloudflare` package** — public provider at `0.0.1`;
   define subpaths and make it the sole Cloudflare engine owner.
2. **ADR-0027 — dual runtime and build target** — Bun is the development
   runtime; a Bun-bundled web-standard Fetch handler is the production runtime
   hosted by Workers. `@kwivajs/cloudflare` owns build and deploy.
3. **ADR-0028 — binding-aware configuration** — map `fetch(request, env, ctx)`
   bindings into Core config; define the `process.env` boundary; never replace
   `process.env` wholesale.
4. **ADR-0029 — Hyperdrive dialect in `@kwivajs/data`** — third sealed dialect
   with per-request clients; transaction-mode constraints; `directUrl` stays
   deploy-only. Amends ADR-0010.
5. **ADR-0030 — lazy boot and generated manifest** — 1-second startup budget,
   memoized first-request boot, build-time manifest; additive option on
   `@kwivajs/testing/boot`. Amends ADR-0024.
6. **ADR-0031 — Workers Static Assets** — asset build output, `run_worker_first`
   routing, and version-skew behavior.
7. **ADR-0032 — durable work adapters** — Queues and Workflows sit behind the
   `@kwivajs/jobs` contract; Worker uptime is never an execution guarantee.
8. **ADR-0033 — R2 via files-sdk** — confirm R2 is a configured `s3` disk in
   `@kwivajs/storage`; no new storage engine. Relates to ADR-0018.
9. **ADR-0034 — cache/KV on Workers** — Keyv memory and Postgres drivers in the
   first waves; Workers KV adapter deferred to an ADR-0019 amendment.
10. **ADR-0035 — Durable Object realtime** — opt-in WebSocket hub; Postgres
    `LISTEN`/`NOTIFY` is not viable through Hyperdrive transaction pooling.
11. **ADR-0036 — Management API client ownership** — `@kwivajs/cloudflare/sdk`
    is the sole owner of the Cloudflare Management API client.
12. **ADR-0037 — platform MCP boundary** — Cloudflare management MCP is
    development-only; Kwiva's `/mcp` surface stays in the Worker. Relates to
    ADR-0021.
13. **ADR-0038 — auth coexistence** — Cloudflare Access protects previews;
    Kwiva auth remains the app-facing authority.

**Exit criteria**

- Every new engine has one named owner package.
- Every policy decision has an ADR link from this document.
- No model IR change is proposed.
- R3 remains deferred and ADR-gated.

## Phase C0 — spikes and ADRs

**Goal:** prove the runtime shape before committing to it.

Run these spikes:

1. **Elysia under workerd** — boot an Elysia app and call `handle()` from a
   Worker via `wrangler dev`. Confirm no Bun-only internals.
2. **Bun-built ESM under workerd** — build with `target: "browser"`,
   `format: "esm"`, and the custom condition, then load the artifact with
   `wrangler dev`.
3. **Hyperdrive per-request client** — connect with `pg@8.16.3` using
   `env.HYPERDRIVE.connectionString` and Kysely `0.26.3`; verify transactions,
   named prepared statements, and rollback.
4. **Startup budget** — run `wrangler check startup` on a realistic bundle and
   keep it under 1 second.
5. **Asset routing** — verify `run_worker_first` gives SSR routes to the Worker
   while hashed assets are served directly.
6. **`waitUntil` seam** — verify R2b `afterResponse` reaches `ctx.waitUntil`.

**Exit criteria**

- All spikes green, with any adapter decisions recorded in an ADR amendment.
- ADR-0026 through ADR-0038 merged as decisions land.
- No implementation code merged that contradicts a spike result.

## Phase C1 — provider package, data path, and bindings

**Goal:** make the full app run in a Worker against Postgres through Hyperdrive
without leaking Bun into the bundle.

### Changes

Scaffold `packages/cloudflare` with `name: "@kwivajs/cloudflare"` and version
`0.0.1`:

- `src/index.ts` for `defineCloudflare`, `createCloudflareProvider`,
  `cloudflareDatabaseConfig`, and `r2DiskConfig`.
- Subpath folders for `build`, `deploy`, `worker`, `sdk`, `queues`, `workflows`,
  `realtime`, `mcp`, and `ai`.
- `index.ts` in every folder for the folder-convention gate.
- A `minor` changeset that publishes the new package.

Add `src/dialect/cloudflare-hyperdrive.ts` and
`src/dialect/cloudflare/index.ts` in `@kwivajs/data`, plus the conditional export.

Extend the shared boot seam additively:

```ts
bootAppFromRoot({
  root: appRoot,
  manifest: generatedManifest, // new optional field
  configureDb: false, // the Worker dialect owns this
});
```

Dev and tests keep the existing disk-based path.

### Environment mapping

| Cloudflare binding                      | Kwiva use                                          |
| --------------------------------------- | -------------------------------------------------- |
| `env.HYPERDRIVE.connectionString`       | Pooled Postgres for app traffic                    |
| `env.HYPERDRIVE_FRESH.connectionString` | Cache-disabled reads and search-after-write        |
| `env.ASSETS`                            | Static asset fetch for SSR fallbacks               |
| `env.KWIVA_JOBS`                        | Queue producer for durable jobs                    |
| `env.APP_URL`, `env.DATABASE_URL`       | Text/secrets mirrored into Kwiva config            |
| `env.R2_*`                              | Values passed to `@kwivajs/storage` R2 disk config |
| `ctx.waitUntil`                         | `afterResponse` and short background work          |

### Tests

- `cloudflareDatabaseConfig()` returns a standard `DatabaseConfig`.
- Binding precedence: explicit config, then `env`, then `process.env`.
- Per-request `pg` client creation; no module-scope Pool in the Worker dialect.
- Transaction rollback and named prepared statements.
- Session-level advisory lock usage is rejected in tests.
- `waitUntil` bridge is called for `afterResponse` work.
- Lazy boot is memoized per isolate.
- No live Cloudflare call in unit tests.

### Docs and changesets

- Update `docs/framework/04-stack-decision.md`.
- Update `docs/framework/06-package-map.md` with `@kwivajs/cloudflare`.
- Update `docs/framework/10-database.md` for the third dialect.
- Add a new-package changeset for `@kwivajs/cloudflare` and a `minor` changeset
  for `@kwivajs/data`.

**Exit criteria**

- A Worker answers a Fetch request against Postgres through Hyperdrive.
- The Node data path and the Bun data path are unchanged.
- `bun run ci` is green.

## Phase C2 — build, Wrangler config, CLI, and previews

**Goal:** produce a deployable Worker artifact and make previews a first-class
workflow.

### Changes

In `@kwivajs/cloudflare/build`:

- Add `buildCloudflareWorker()` with the `Bun.build` options above.
- Generate the in-memory manifest for config, units, layouts, and assets.
- Inject `KWIVA_RUNTIME` and `KWIVA_APP_ROOT` with `define`.
- Emit `dist/worker/worker.js`, `public/`, and external sourcemaps.
- Run the no-`bun`, no-disk-discovery, no-literal-secret, size, and startup gates.

In `@kwivajs/cloudflare/deploy`:

- Add `defineCloudflareProject` and Wrangler config generation.
- Add plan and status types for bindings and environments.
- Generate the preview environment config.
- Own the direct-connection migration runner.

In `@kwivajs/cli`:

- Add `kwiva make:cloudflare`, `kwiva cloudflare:build`, `kwiva cloudflare:status`,
  `kwiva cloudflare:deploy:plan`, `kwiva cloudflare:deploy`, and the migration
  and preview commands.
- Update the help output in `packages/cli/src/commands/index.ts`.
- Keep every command a thin wrapper; no Wrangler import in `@kwivajs/cli`.

In CI docs and generators:

- One preview environment per pull request.
- One short-lived environment per CI test run.
- Clean up previews after use.
- Protect the production environment.

### Gates

- Add `wrangler`, `cloudflare:workers`, and the Cloudflare Management API client
  to `test/functionality/engine-imports.test.ts` with `packages/cloudflare` as
  sole owner.
- Keep `@kwivajs/cli` a leaf; keep `@kwivajs/data` independent of `@kwivajs/cloudflare`.
- Add CLI command tests with a mocked Wrangler/API layer and no network calls.
- Add a bundle test that loads the artifact under `wrangler dev` and calls
  `handler.fetch(new Request(...))`.

### Changeset

- `minor` for `@kwivajs/cloudflare`, `@kwivajs/cli`, and `@kwivajs/data` when
  migration behavior changes.

**Exit criteria**

- `wrangler deploy --dry-run` accepts the generated config and artifact.
- The built Worker answers a Fetch request.
- Runtime disk discovery is absent from the bundle.
- A preview environment has its own bindings and database.

## Phase C3 — durable work and `waitUntil`

**Goal:** make durable work survive Worker eviction.

### Changes

In `@kwivajs/cloudflare/queues`:

- Add a producer adapter that enqueues Kwiva jobs through `env.KWIVA_JOBS`.
- Add a consumer handler that maps Queue messages into `@kwivajs/jobs` execution.
- Require idempotency keys because delivery is at least once.

In `@kwivajs/cloudflare/workflows`:

- Add a durable step adapter for multi-step jobs with retries, sleeps, and
  `waitForEvent`.
- Keep the Workflow entrypoint in the Worker export surface, generated by the
  deploy step.

In `@kwivajs/cloudflare/worker`:

- Wire `ctx.waitUntil` into the R2b `afterResponse` seam.
- Send work that cannot finish in 30 seconds to a Queue.
- Add a no-op shim for Bun dev and tests.

In `@kwivajs/jobs`:

- Consume adapters through a structural contract; do not import Cloudflare
  engines.
- Keep the Postgres-backed queue as the portable default.

### Changeset

- `minor` for `@kwivajs/cloudflare`, `@kwivajs/cli`, and `@kwivajs/jobs` when queue
  behavior or docs change.

**Exit criteria**

- Worker eviction does not lose jobs.
- Queue delivery is idempotent.
- No queue semantics depend on Worker uptime or `ctx.waitUntil`.

## Phase C4 — static assets and R2

**Goal:** serve the browser bundle and user uploads from Cloudflare without new
engines.

### Changes

- Emit the client bundle to `public/` with hashed asset names.
- Generate `assets.directory`, `assets.binding`, and `run_worker_first`.
- Add `r2DiskConfig()` mapping to the existing `@kwivajs/storage` `s3` adapter.
- Keep tenant scoping and signed upload URLs unchanged.
- Document asset version skew under gradual deployments.

### Gates

- No Cloudflare or R2 credential in client code.
- Tenant-scoped keys remain enforced.
- Signed URL lifetimes still pass ADR-0018 capability validation.

### Changeset

- `minor` for `@kwivajs/cloudflare` and `@kwivajs/cli`.

**Exit criteria**

- SSR pages and hashed assets serve from one Worker.
- Browser uploads use signed URLs to R2.
- `kwiva storage:sync` still works between local and R2 disks.

## Phase C5 — realtime and WebSockets

**Goal:** provide live queries without Postgres `LISTEN`/`NOTIFY`.

### Changes

In `@kwivajs/cloudflare/realtime`:

- Add a Durable Object WebSocket hub with hibernation.
- Expose sealed query subscription helpers to `@kwivajs/events`.
- Keep the DO class in the Worker export surface, generated by the deploy step.
- Provide txid helpers compatible with the R2b optimistic mutation settlement.

In `@kwivajs/events` and `@kwivajs/client`:

- Consume provider-neutral live-query contracts; no Cloudflare imports.
- Keep Realtime opt-in.

### Changeset

- `minor` for `@kwivajs/cloudflare`, `@kwivajs/events`, and `@kwivajs/client`.

**Exit criteria**

- Live queries work without session-level Postgres connections.
- The Durable Object hub is opt-in.
- The graph gate remains green.

## Phase C6 — policy services

**Goal:** resolve the remaining service boundaries in smaller waves.

### Cache and KV

- Document per-isolate memory cache semantics.
- Add opt-in Postgres Keyv configuration through Hyperdrive.
- Do not add a Workers KV adapter without an ADR-0019 amendment.

### Search

- Document Hyperdrive cache behavior for `Post.search()`.
- Require `HYPERDRIVE_FRESH` for search-after-write paths.
- Keep all FTS SQL in `@kwivajs/data`.

### Auth and Access

- Keep Kwiva auth as the app-facing authority.
- Use Cloudflare Access to protect previews only.
- No automatic session sharing.

### MCP

- Keep the Kwiva `/mcp` mount in the Worker.
- Cloudflare management MCP stays development-only, read-only, and
  project-scoped.

### AI

- Do not add Workers AI or AI Gateway clients without a Kwiva AI seam ADR.

### Changesets

Separate `minor` changesets for each package whose behavior changes.

## Example deployment — `todo-app-m4-m7`

This walkthrough deploys the entire example application as one Cloudflare Worker.
The commands and APIs below are proposed surfaces from phases C1 through C5.

### Topology

| Component           | Development              | Production                                 |
| ------------------- | ------------------------ | ------------------------------------------ |
| Kwiva HTTP app      | Bun, direct source       | Cloudflare Worker, ESM bundle              |
| Database            | PGLite or local Postgres | Postgres via Hyperdrive                    |
| Migrations          | Local direct connection  | Direct connection, deploy step             |
| Jobs                | In-memory/local          | Queue producer + portable Postgres queue   |
| Cache/KV            | Keyv memory              | Keyv memory per isolate, optional Postgres |
| Search              | Postgres FTS             | Postgres FTS via Hyperdrive                |
| Storage             | Local disk               | R2 via files-sdk `s3` disk                 |
| Static assets       | CLI dev output           | Workers Static Assets                      |
| Preview environment | Local data dir           | Worker Preview + preview database          |

### Add the dependency

In `examples/todo-app-m4-m7/package.json`:

```json
{
  "dependencies": {
    "@kwivajs/cloudflare": "0.0.1"
  },
  "devDependencies": {
    "@kwivajs/cli": "0.1.0",
    "wrangler": "^4"
  }
}
```

### Add a Cloudflare config section

Create `src/config/cloudflare.ts`:

```ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  projectId: "",
  compatibilityDate: "2026-11-17",
  bindings: {
    hyperdrive: "HYPERDRIVE",
    freshHyperdrive: "HYPERDRIVE_FRESH",
    assets: "ASSETS",
    queue: "KWIVA_JOBS",
  },
  branches: {
    root: { protected: true },
    preview: { enabled: true, cleanup: true },
  },
});
```

`projectId` and binding IDs come from the deployment environment through
Core's upper-snake env override convention.

### Change the database config

Replace `src/config/database.ts`:

```ts
import { defineConfig } from "@kwivajs/core";
import { cloudflareDatabaseConfig } from "@kwivajs/cloudflare";

export default defineConfig(cloudflareDatabaseConfig());
```

`cloudflareDatabaseConfig()` returns a standard `DatabaseConfig` with
`driver: "postgres"`, a pooled URL placeholder resolved from Hyperdrive at
runtime, and a direct URL used only by the deploy-time migration step.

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

For the Worker, pass a config whose dialect factory reads `env.HYPERDRIVE` and
leave migrations to the deploy step. Local tests and Bun dev keep using PGLite.

### Add the two entrypoints

Dev entry, `src/bootstrap/dev.ts`:

```ts
import { startTodoServer } from "./server";

if (import.meta.main) {
  const booted = await startTodoServer(3000);
  console.debug("todo-app-m4-m7 listening on port", booted.server.port);
}
```

Production entry, `src/bootstrap/worker.ts`:

```ts
import { defineCloudflareWorker } from "@kwivajs/cloudflare/worker";

import { createTodoServer } from "./server";

let bootPromise:
  Promise<Awaited<ReturnType<typeof createTodoServer>>> | undefined;

function getBootedApp() {
  bootPromise ??= createTodoServer();
  return bootPromise;
}

export default defineCloudflareWorker({
  fetch: (request, env, ctx) =>
    getBootedApp().then((booted) =>
      booted.server.handle(request, { env, ctx })
    ),
});
```

The build replaces the dev boot block through `define`, so it never executes in
the Worker bundle.

### Generate and build

```bash
bunx kwiva make:cloudflare
bunx kwiva cloudflare:build
bunx wrangler check startup dist/worker/worker.js
```

Review the generated `wrangler.jsonc` and the gate output. The `main` field must
point at `./dist/worker/worker.js`.

### Provision and deploy

```bash
bunx kwiva cloudflare:deploy:plan
bunx kwiva cloudflare:deploy
bunx kwiva cloudflare:status
```

`kwiva cloudflare:deploy` builds assets and the Worker, runs migrations on the
direct URL, generates `wrangler.jsonc`, then calls Wrangler. Review the plan
output before applying it.

Retrieve the Worker URL:

```bash
bunx wrangler whoami
bunx wrangler deployments list --name todo-app-m4-m7
```

Set `APP_URL` and user-defined secrets through the generated config or
`wrangler secret put`. Do not put secrets in the bundle.

### Deploy a preview

```bash
bunx kwiva cloudflare:preview:create pr-42
bunx kwiva cloudflare:migrate --env pr-42
bunx kwiva cloudflare:deploy --env pr-42
bunx kwiva cloudflare:preview:delete pr-42
```

### Verify the deployment

Run the same HTTP suite against both runtimes:

```bash
# Bun dev
bun run dev
bun test test/http.test.ts

# Built Worker under workerd
bunx kwiva cloudflare:build
bunx wrangler dev
bun test test/http.test.ts
```

Then verify on the deployed environment:

- The Worker answers SSR pages and `/api/todos` over Fetch.
- Reads and writes use Hyperdrive.
- Migrations ran through the direct URL before activation.
- Todo events still reach `@kwivajs/events` listeners.
- Jobs enqueue into the Queue.
- Search uses `Post.search()` through the same FTS SQL.
- Uploads use signed URLs to R2.
- `/mcp` serves the Kwiva tool surface inside the Worker.
- The bundle contains no `bun` specifier.
- `wrangler check startup` is under 1 second.
- A preview environment has independent bindings and data.

## Cross-cutting gates and verification

### Engine-seal map

| Engine                           | Sole owner            |
| -------------------------------- | --------------------- |
| `wrangler`                       | `packages/cloudflare` |
| `cloudflare:workers`             | `packages/cloudflare` |
| Cloudflare Management API client | `packages/cloudflare` |
| `pg`                             | `packages/data`       |
| `files-sdk` and provider peers   | `packages/storage`    |
| `keyv`, `@keyv/*`                | `packages/core`       |
| `@modelcontextprotocol/server`   | `packages/mcp`        |

No Cloudflare engine import may appear in another package or in app code. Other
packages may import `@kwivajs/cloudflare` subpaths for Kwiva-shaped adapters.

### Dependency graph

- `@kwivajs/cloudflare` depends only on `@kwivajs/core`.
- `@kwivajs/cli` depends on `@kwivajs/cloudflare`; no package depends on `@kwivajs/cli`.
- `@kwivajs/data` does not depend on `@kwivajs/cloudflare`.
- `@kwivajs/storage`, `@kwivajs/core`, `@kwivajs/search`, `@kwivajs/mcp`,
  `@kwivajs/events`, and `@kwivajs/client` keep their existing owners and consume
  structural adapters only.
- If a direct package dependency closes a cycle, pass the adapter from
  `src/bootstrap/` instead.

### Bundle gates

- No `bun` or `bun:` specifier in `dist/worker/worker.js`.
- No runtime config or unit discovery from disk.
- No literal `DATABASE_URL` or Hyperdrive connection string in the artifact.
- The built module default-exports a `fetch` method.
- Uncompressed size is under 64 MiB.
- `wrangler check startup` is under 1 second.
- The artifact loads under `wrangler dev` and answers a `Request`.

### Dual-runtime parity

The default HTTP, auth, jobs, search, storage, MCP, and page tests must pass
against both Bun dev and the built Worker. Differences are treated as bugs, not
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

Wave-specific gates must also pass. Live Cloudflare calls belong in an opt-in
integration suite guarded by environment variables and preview cleanup.

### Definition of done for each wave

- ADRs are merged before engine code lands.
- New public constructs have a `defineX` factory and `make:` generator.
- Engine-seal, graph, barrel, size-budget, and folder-convention gates pass.
- Barrel changes are additive only.
- Docs describe the new behavior.
- A `minor` changeset covers every changed package.
- A new-package changeset covers `@kwivajs/cloudflare` on its first wave.
- No baseline increases appear in `size-budget.test.ts`.
- No live Cloudflare dependency appears in the default test suite.

## Risks and mitigations

| Risk                                                       | Mitigation                                                                                                       |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Provider package becomes a god package                     | Keep to config, env, build, deploy, and engine adapters; do not reimplement Kwiva concerns.                      |
| Elysia `handle()` depends on Bun internals under workerd   | Spike C0 before committing; add a Node/worker adapter behind the condition if needed.                            |
| Bun-only import leaks into the bundle                      | Bundle gate rejects any `bun` specifier; the `"kwiva-cloudflare"` condition keeps `bun-sql.ts` out of the graph. |
| Startup exceeds 1 second                                   | Lazy boot, generated manifest, no top-level schema work, `wrangler check startup` gate.                          |
| `pg` resolves to a browser shim that cannot use Hyperdrive | Custom condition plus a dedicated Hyperdrive dialect; spike C0.                                                  |
| Hyperdrive cache breaks read-after-write                   | Separate cache-disabled `HYPERDRIVE_FRESH` binding for those paths.                                              |
| Transaction pooling breaks session-state patterns          | Ban session advisory locks; `SET` per transaction; contract tests.                                               |
| 128 MB isolate limit                                       | Streaming responses, no large buffering, Zod ≥4.5.0, memory profiling.                                           |
| Six-connection cap and 10k subrequests                     | Per-request client with bounded concurrency; document limits.                                                    |
| `ctx.waitUntil` 30-second cap                              | Queue overflow for anything longer.                                                                              |
| Isolate eviction mid-request                               | Treat as a restart; retries, idempotency, durable queues.                                                        |
| Worker uptime treated as a queue guarantee                 | Keep durable work in `@kwivajs/jobs`; require idempotency keys.                                                  |
| Preview bindings are partially shared                      | Document the isolation matrix; dedicated preview Hyperdrive config.                                              |
| Static asset version skew                                  | Use hashed assets; document `run_worker_first` and gradual deployment behavior.                                  |
| Search results stale after writes                          | Use `HYPERDRIVE_FRESH` for search-after-write paths.                                                             |
| Keyv memory is per-isolate                                 | Document it; use Postgres driver when a shared cache is required.                                                |
| Workers KV would break the Keyv seal                       | Defer to an ADR-0019 amendment and a single adapter file in `@kwivajs/core`.                                     |
| R2 credentials leak into client code                       | Configure the existing `s3` disk only on the server; use signed URLs.                                            |
| Kwiva MCP and management MCP are conflated                 | Kwiva `/mcp` stays in the app; Cloudflare management MCP is development-only.                                    |
| `wrangler.jsonc` changes infrastructure                    | Require `kwiva cloudflare:deploy:plan` review before `kwiva cloudflare:deploy`.                                  |
| R2b work is uncommitted                                    | Land R2b changesets before starting Cloudflare waves; keep separate changesets.                                  |

## Production checklist coverage

Cloudflare deployment guidance reduces to these checks for Kwiva:

- Use a Workers Paid plan for production; Free has a 10 ms CPU limit and
  100,000 daily requests.
- Set `compatibility_date` to the researched date and enable `nodejs_compat`.
- Verify bundle size under 64 MiB and startup under 1 second.
- Keep memory under 128 MB per isolate.
- Use Hyperdrive for Postgres, with a cache-disabled binding where needed.
- Run migrations in a separate deploy step over a direct connection.
- Keep `pg` clients per request and connection concurrency bounded.
- Configure Workers Static Assets with hashed names and explicit
  `run_worker_first` patterns.
- Make previews isolated, protected, and disposable.
- Use Queues or Workflows for durable work; never `ctx.waitUntil`.
- Require idempotency keys for Worker-triggered jobs.
- Verify R2 tenant scoping and signed URL lifetimes.
- Keep Cloudflare management MCP and Access out of the production app surface.
- Enable observability, Workers Logs, and Tail Workers for `afterResponse`
  diagnostics.

## Non-goals

Do not do the following in the first Cloudflare waves:

1. Replace `@kwivajs/jobs` with Worker lifetime or `ctx.waitUntil`.
2. Replace Kysely or move Postgres FTS out of `@kwivajs/data`.
3. Add a second S3 engine for R2; use the `@kwivajs/storage` `s3` disk.
4. Add a second cache/KV engine; Keyv stays in `@kwivajs/core`.
5. Wire Workers KV into Kwiva without an ADR-0019 amendment.
6. Replace Kwiva auth with Cloudflare Access.
7. Expose Cloudflare management MCP tools in a production app.
8. Enable Workers AI, AI Gateway, D1, or Vectorize without an ADR.
9. Create `@kwivajs/cloudflare` before its package ADR. After approval, do not
   scatter Cloudflare engines into other packages.
10. Make `@kwivajs/cloudflare` reimplement models, routing, sessions, queues, or
    rendering.
11. Ship a Worker artifact that still references the Bun runtime.
12. Keep a separate "Bun host + Cloudflare backend" hybrid as the documented
    production path. Full-app Worker deployment is the target.

## Execution order

1. **C0** — spikes and ADRs, including the dual-runtime ADR, the
   `@kwivajs/cloudflare` package ADR, and the Hyperdrive dialect ADR.
2. **C1** — scaffold `@kwivajs/cloudflare`; add the Hyperdrive dialect, binding
   env contract, and lazy boot.
3. **C2** — build pipeline, generated manifest, Wrangler config, migrations,
   CLI, and previews.
4. **C3** — Queues and Workflows adapters behind `@kwivajs/jobs`.
5. **C4** — static assets and R2 via the existing `s3` disk.
6. **C5** — Durable Object realtime and WebSocket support.
7. **C6** — cache/KV policy, search behavior, auth coexistence, MCP boundary,
   and AI deferral.
8. **Example proof** — apply C1 through C5 to `examples/todo-app-m4-m7` and
   verify the walkthrough in this document, including dual-runtime parity.

Each wave ships as its own `minor` changeset and stays separate from the R2b
and Neon changesets. Update this document at the end of each wave with links to
the ADRs, changesets, and implementation commits.

## Open decisions

Confirm these boundaries before implementation:

1. **Database** — Hyperdrive to bring-your-own Postgres is the recommended
   first wave. D1 is a separate ADR because it is SQLite, not a Kysely Postgres
   target.
2. **Durable work** — native Queues and Workflows drivers behind the
   `@kwivajs/jobs` contract, with the Postgres queue as the portable default.
3. **Realtime** — Durable Objects as the first supported path, since Postgres
   `LISTEN`/`NOTIFY` cannot work reliably through Hyperdrive transaction
   pooling.
4. **Cache** — per-isolate Keyv memory in the first wave; Postgres Keyv driver
   when a shared cache is required; Workers KV deferred.
5. **Assets** — Workers Static Assets first; R2 custom domain only if asset
   semantics require it.
6. **Ordering** — land the Neon N0–N2 data dialect seam first so both providers
   can share `@kwivajs/data` without a dependency cycle.
7. **Elysia on workerd** — resolve spike C0 before C2. If `handle()` needs
   Bun internals, add a Worker adapter behind the `"kwiva-cloudflare"`
   condition and record it in an ADR amendment.
