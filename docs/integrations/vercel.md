# Vercel platform integration plan

This plan is for framework maintainers adding Vercel deployment support to
Kwiva. It describes what you build, which Kwiva package owns each Vercel
capability, and how you verify each wave.

The target shape is one Kwiva application running in two modes from the same
source tree:

- **Development:** Bun runs the source directly. `bun run dev` boots through
  the shared boot seam with PGLite or a local Postgres, the Bun.SQL dialect, and
  `import.meta.main`.
- **Production:** Bun's bundler compiles that same source into one Vercel
  Function entry. Vercel's Bun runtime hosts a single web-standard `fetch`
  handler built on `AppServer.handle()`. Neon supplies pooled Postgres, Upstash
  Redis supplies shared cache/KV, Vercel Blob stores files, and Vercel static
  output serves the client bundle.

`@kwivajs/vercel` owns both sides of the production path: it builds the function
bundle, generates `vercel.json`, and exposes the runtime adapter. `@kwivajs/cli`
exposes thin `kwiva vercel:*` commands that delegate to that package.

This document mirrors `docs/integrations/neon.md` and
`docs/integrations/cloudflare.md`. Those two plans are the precedence for
package boundaries, phase structure, gates, and release discipline. Where this
plan differs, the difference is driven by Vercel's function model: one fetch
entry, stateless invocations, and no in-process background work.

## Scope and non-scope

**In scope**

- The `@kwivajs/vercel` provider package and its subpath exports.
- The dual-runtime build target: Bun dev source and a Bun-runtime Vercel
  Function that exports one `fetch` handler.
- Neon Postgres provisioning, pooled/direct URL split, migrations as a
  pre-deploy step, and Postgres FTS search.
- Vercel Blob storage behind the existing `vercel-blob` storage driver, with
  server-issued signed upload URLs.
- Upstash Redis for cache and KV, replacing the memory default in production
  with fail-closed validation.
- Vercel Cron plus an external queue seam for scheduled and queued work.
- Auth coexistence, mail transports, events, MCP streamable HTTP, realtime
  fallback, and the typed client/asset manifest.
- Static output, domains, preview isolation, secrets, edge security policy,
  health checks, logging, metrics, alerts, rollout, and rollback.
- CLI commands, example walkthroughs, changesets, and the full gate matrix.

**Out of scope**

- `@kwivajs/panel` and `@kwivajs/ui-kit` (M12). Vercel AI Gateway and Edge Config
  seams are deferred with an ADR-backed decision, not built in these waves.
- Replacing Kwiva auth with a Vercel-native identity product.
- Running PGLite in production. Its filesystem is instance-local and
  ephemeral; it stays a dev/test driver.
- Importing `@vercel/*`, `files-sdk`, `elysia`, `kysely`, `keyv`, or
  `@modelcontextprotocol/*` from app code or from the wrong package.
- Running WebSocket upgrades inside Vercel Functions until a spike proves the
  platform supports them.
- Database downgrades or automatic rollback of schema changes.
- Long-running in-process jobs inside a function invocation.

**Precedence**

- Engine seals (ADR-0001–0004, ADR-0009–0012, ADR-0018–0021) outrank the
  convenience of a provider SDK.
- The `@kwivajs/*` dependency graph stays acyclic (ADR-0009).
- The model IR stays frozen and additive-only.
- Every new app-facing construct ships as a `defineX` factory plus a `make:`
  generator. Configuration, layouts, and the typed client remain plain
  sections/folders.

## Source basis

Verified against current Vercel documentation:

- Vercel Functions support Bun as an official runtime, alongside Node.js,
  Python, Rust, Go, Ruby, Wasm, and Edge —
  `https://vercel.com/docs/functions/runtimes`.
- Vercel recommends one shared `api/` entry point with a single `fetch`
  handler that routes all methods and paths, with shared utilities outside
  `api/` so Fluid compute can reuse warm instances —
  `https://vercel.com/docs/functions/runtimes/node-js`.
- Blob uploads can use server-issued signed URLs through `issueSignedToken` and
  `presignUrl`, or `handleUploadPresigned`, with CDN-enforced constraints such
  as `allowedContentTypes` —
  `https://vercel.com/docs/vercel-blob/vercel-signed-urls`.
- Marketplace storage integrations (Neon, Upstash Redis, and others) inject
  credentials as environment variables; `vercel install neon` provisions and
  links a resource in one step —
  `https://vercel.com/docs/marketplace-storage`.

Verified against this repository:

- `AppServer.handle(request): Promise<Response>` is the existing web-standard
  entry (`packages/http/src/server/server.ts:57`).
- `server.start()` and `server.handle()` already share the same Elysia
  instance, so dev/prod parity is testable without a second router.
- `loadAppConfig(root)` is the CLI loader and `applyConfigSections(config)` is
  the shared config wiring seam in `packages/testing/src/boot/config-sections.ts`;
  the CLI re-exports it from `packages/cli/src/server/config-sections.ts`.
- Production `driver: "postgres"` uses the vendored `{ SQL } from "bun"`
  dialect (`packages/data/src/dialect/bun-sql.ts:1`,
  `packages/data/src/dialect/kysely.ts:40`).
- Search is Postgres FTS only and shares the application database
  (`packages/search/src/config/search-config.ts:8`).
- Storage already registers `vercel-blob` through
  `files-sdk/vercel-blob` (`packages/storage/src/storage/files-adapter.ts:50`).
- Cache/KV support `redis` and `postgres` Keyv drivers with `CACHE_URL`,
  `REDIS_URL`, and `DATABASE_URL` fallbacks
  (`packages/core/src/store/keyv-adapter.ts:76-93`). The default is `memory`.
- Jobs allow `driver: "memory" | "pg-boss"` with env references, not literal
  credentials (`packages/jobs/src/config/jobs-config.ts:29-65`); Croner is the
  sealed scheduling engine.
- MCP streamable HTTP forbids `auth: "none"` and requires session or bearer
  auth (`packages/mcp/src/config/mcp-config.ts:52-54`). The HTTP handler is not
  auto-mounted.
- `withApp` does not instantiate services or initialize all M11 sections. The
  custom composition root in `examples/todo-app-m4-m7/src/bootstrap/server.ts`
  is the proven pattern.
- Hashed asset names resolve through `assetUrl()` and
  `KWIVA_ASSET_MANIFEST` (`packages/storage/src/assets/assets.ts:47-56`).
- No `@kwivajs/vercel` package exists yet; this document is the integration plan.
- The stale Bun-on-Vercel note in `docs/research/08-bun.md` is corrected: Bun is
  an official Vercel Functions runtime and is the product-DX default.

**Items requiring a spike before implementation** (each is an exit criterion
of V0):

- `Bun.SQL` Postgres outbound TCP on the Vercel Bun runtime, on the target
  plan and region.
- Vercel Bun function entry export shape (`export const fetch` versus
  `export default { fetch }`) and `maxDuration`/memory limits.
- Fluid compute behaviour and warm-instance reuse with a memoized boot.
- WebSocket upgrade support on Vercel Functions. Assume **no**.
- Streaming and SSE behaviour of `elysia.handle(request)` through the function
  shim.
- Exact option key for the Blob token in `files-sdk/vercel-blob` and the
  injected Blob token variable name.
- Whether Vercel Queues, Edge Config, and the AI Gateway are available on the
  target plan; treat all three as optional until verified.

## What Vercel is

Vercel is a deployment platform built around immutable deployments. A git push
or CLI call produces a build artifact; that artifact is served from a global
network; each requested path is handled either by static output or by a
Function. Preview Deployments give every branch or commit its own URL, and
production traffic moves between immutable deployments by alias promotion.

The pieces this plan uses:

| Vercel primitive                                         | Role in a Kwiva app                                                        |
| -------------------------------------------------------- | -------------------------------------------------------------------------- |
| Functions (Bun runtime)                                  | One fetch handler for all HTTP routes, MCP, and health checks              |
| Fluid compute                                            | Warm instance reuse so DB pools and boot state survive between invocations |
| Static output and CDN                                    | Client bundle, hashed assets, images, and SPA fallback                     |
| Neon Marketplace integration                             | Postgres with separate pooled and direct URLs                              |
| Upstash Redis Marketplace integration                    | Shared cache and KV across stateless instances                             |
| Vercel Blob                                              | User uploads and generated files                                           |
| Vercel Cron                                              | Time-based triggers that call an authenticated internal endpoint           |
| Environment variables and secrets                        | Per-environment config injected into functions                             |
| Preview Deployments                                      | Branch-scoped origin URLs and data for development and review              |
| Firewall and rate limiting                               | Origin hardening behind the Cloudflare edge owner                          |
| Log drains, OpenTelemetry, Web Analytics, Speed Insights | Operational and client observability                                       |
| Custom domains and TLS                                   | Origin hostnames only; Cloudflare owns production domains and TLS          |
| CLI and REST API                                         | `link`, `env`, `deploy`, `promote`, `alias`, `logs`, rollback              |

Legacy Vercel Postgres and Vercel KV are not target services. Use the Neon and
Upstash Marketplace integrations so credentials are injected and billing is
unified.

This document is superseded by decision D2 in
`docs/features/cloud-platform-integrations.md` for production topology:
Cloudflare is always in front, including for Vercel compute. Cloudflare owns
domains, TLS, WAF, bot control, preview access, and rate limiting. Vercel
Firewall, rate limiting, and domains are origin-hardening controls only and do
not replace the Cloudflare policy layer.

## Why this is platform integration

A Kwiva app never imports an engine directly, and a platform is an engine in
this sense. Vercel touches six framework seams at once:

1. **HTTP entry.** The function needs one fetch handler, not a listening
   server. The seam already exists but must be wrapped and memoized.
2. **Runtime.** The production Postgres dialect is Bun.SQL. The function
   runtime must be Bun, or the data package needs a new dialect and an ADR.
3. **State.** Cache and KV default to memory. On stateless functions that is a
   correctness bug, not a performance choice, so production config must be
   validated at build time.
4. **Files.** Blob storage already has a sealed driver, but signed uploads,
   token scoping, and asset manifests need provider-side wiring.
5. **Work.** Croner and the memory job driver assume a long-lived process.
   Vercel needs external queuing and a trigger endpoint.
6. **Trust.** Cloudflare edge policy and Vercel origin hardening, secrets,
   preview access, and MCP bearer auth must be configured outside app code and
   still honour Kwiva's auth authority.

Doing this in app code would scatter Vercel SDK calls through controllers and
break the engine-import gate. A provider package keeps the boundary sealed.

## Runtime and deployment shape

### Development

```text
bun run dev
  -> src/index.ts (import.meta.main)
  -> shared composition root
  -> loadAppConfig("src/config", root, env())
  -> createServer().start(port)
  -> PGLite driver (default) or local Postgres via Bun.SQL
  -> memory/file cache and KV, local disk storage
  -> stdio MCP optional
```

### Production

```text
kwiva vercel:build
  -> load app config and compose the app once at build time where possible
  -> Bun.build the shared source for the Vercel Bun runtime
  -> emit one api/index entry exporting fetch
  -> emit vercel.json (build command, output directory, rewrites, headers,
     maxDuration, regions, cron triggers)
  -> copy hashed client assets and write KWIVA_ASSET_MANIFEST

Vercel deployment
  -> api/index fetch(request) -> cached boot -> server.handle(request)
  -> Postgres via pooled DATABASE_URL (Neon)
  -> cache/KV via Upstash Redis
  -> files via Vercel Blob
  -> search via Postgres FTS
  -> MCP at /mcp with bearer auth
  -> /health/live and /health/ready
```

The fetch handler must resolve the boot once per warm instance:
`globalThis[kWivaVercelApp]` caches the composed app and `AppServer`. Per-request
work is only `server.handle(request)` plus request-scoped context. Never reopen
config, re-register models, or rebuild the Elysia instance inside the handler.

### Why Bun's bundler can do this

The rest of the framework already uses Bun's bundler to produce portable
Fetch-handler artifacts (see the Neon and Cloudflare plans). The same tool
serves Vercel: bundle TypeScript directly, keep engine imports sealed, and emit
a web-standard handler. No separate Node transpilation layer and no framework
runtime in the function.

### Functions are the runtime, not the queue

A Vercel Function handles a request and then may be frozen or discarded. It is
not a worker process. Anything that must survive a request — queued jobs,
scheduled work, WebSocket connections, in-memory pub/sub — needs an external
service or a different runtime. This constraint drives V5 and V6 of this plan.

## Runtime seam audit

| Concern    | Current Kwiva seam                                         | Vercel requirement                | Work                                           |
| ---------- | ---------------------------------------------------------- | --------------------------------- | ---------------------------------------------- |
| HTTP       | `createServer()` / `AppServer.handle()`                    | one exported `fetch`              | Wrap and memoize; no `listen()` in production  |
| Config     | `loadAppConfig()` / `applyConfigSections()`                | env-injected, validated at build  | Add provider preflight                         |
| Database   | `driver: "pglite" \| "postgres"`, Bun.SQL dialect          | pooled external Postgres          | Force `postgres` in production; split URLs     |
| Migrations | `@kwivajs/data` runner                                     | pre-deploy, never at cold start   | New CLI command and CI job                     |
| Cache      | Keyv `memory\|sqlite\|redis\|postgres`                     | shared Redis                      | Fail closed on memory/file                     |
| KV         | same Keyv seam                                             | shared Redis, namespaced          | Per-environment namespace                      |
| Search     | Postgres FTS in `@kwivajs/data` / `@kwivajs/search`        | same database                     | FTS indexes in migrations                      |
| Storage    | `files-sdk` drivers incl. `vercel-blob`                    | Blob token and signed URLs        | Provider config mapping only                   |
| Assets     | `assetUrl()` + `KWIVA_ASSET_MANIFEST`                      | static output with hashed names   | Emit manifest alongside client bundle          |
| Jobs       | memory driver + Croner scheduling                          | trigger endpoint + external queue | New queue seam, Vercel Cron                    |
| Events     | `sync` / `queued` in-process                               | request-scoped by default         | Document boundary; external bus only if needed |
| Realtime   | Elysia `.ws()` via Bun native WS                           | upgrade support unproven          | SSE fallback or external provider              |
| Auth       | Kwiva sessions, tokens, OAuth, MFA; new `@kwivajs/auth`    | edge gating plus app authority    | Coexistence, no automatic session sharing      |
| Mail       | `@kwivajs/mail` with `mail-resend` / `mail-smtp` providers | HTTP or outbound SMTP egress      | Prefer Resend HTTP; verify SMTP egress         |
| MCP        | `createMcpFetch`, streamable/stdio                         | stateless streamable HTTP         | Mount manually, bearer auth                    |
| Client     | Eden Treaty + typed client                                 | static bundle, SPA fallback       | Build output and rewrites                      |
| Logging    | `@kwivajs/core` evlog logger                               | log drains and correlation ids    | Add request id propagation                     |
| Testing    | `bun test`, dual-runtime parity                            | dev/prod equivalence              | Fetch-shim parity suite                        |
| CLI        | thin provider commands                                     | build/deploy/env/migrate/logs     | Delegate to `@kwivajs/vercel`                  |

## Full integration inventory

Every item below is either required for a production deployment, optional with
a named trigger, or explicitly deferred. This is the checklist the phases
consume.

| #   | Kwiva concern                  | Vercel integration                                      | Owning package                           | Status                             |
| --- | ------------------------------ | ------------------------------------------------------- | ---------------------------------------- | ---------------------------------- |
| 1   | HTTP routing                   | Functions, one fetch entry                              | `@kwivajs/http`, `@kwivajs/vercel`       | Required                           |
| 2   | Runtime                        | Bun Functions, Fluid compute                            | `@kwivajs/vercel`                        | Required                           |
| 3   | Database                       | Neon Marketplace Postgres                               | `@kwivajs/data`, `@kwivajs/vercel`       | Required                           |
| 4   | Pool                           | Neon transaction pooler                                 | `@kwivajs/vercel`                        | Required                           |
| 5   | Migrations                     | CI job via direct URL                                   | `@kwivajs/data`, `@kwivajs/vercel`       | Required                           |
| 6   | Search                         | Postgres FTS                                            | `@kwivajs/data`, `@kwivajs/search`       | Required                           |
| 7   | Cache                          | Upstash Redis                                           | `@kwivajs/core`, `@kwivajs/vercel`       | Required                           |
| 8   | KV                             | Upstash Redis, namespaced                               | `@kwivajs/core`, `@kwivajs/vercel`       | Required                           |
| 9   | File storage                   | Vercel Blob                                             | `@kwivajs/storage`                       | Required                           |
| 10  | Uploads                        | Signed URLs, CDN-enforced constraints                   | `@kwivajs/storage`, `@kwivajs/vercel`    | Required                           |
| 11  | Static client                  | Static output + CDN                                     | `@kwivajs/vercel`                        | Required                           |
| 12  | Hashed assets                  | `KWIVA_ASSET_MANIFEST`                                  | `@kwivajs/storage`, `@kwivajs/vercel`    | Required                           |
| 13  | MCP                            | Streamable HTTP at `/mcp`, bearer auth                  | `@kwivajs/mcp`, `@kwivajs/vercel`        | Required                           |
| 14  | Auth                           | Kwiva auth authority + edge gating                      | `@kwivajs/auth`, `@kwivajs/vercel`       | Required                           |
| 15  | Auth provider                  | `@kwivajs/auth` coexistence                             | `@kwivajs/auth`                          | Optional, ADR-gated                |
| 16  | Mail                           | `mail-resend` or `mail-smtp`                            | `@kwivajs/mail-*`                        | Required for apps that send mail   |
| 17  | Jobs                           | Vercel Cron + external queue                            | `@kwivajs/jobs`, `@kwivajs/vercel`       | Required for scheduled/queued work |
| 18  | Events                         | In-process sync/queued                                  | `@kwivajs/events`                        | Required, no platform service      |
| 19  | Realtime                       | SSE fallback or external provider                       | `@kwivajs/http`, `@kwivajs/vercel`       | Conditional; WS deferred           |
| 20  | Health                         | `/health/live`, `/health/ready`                         | `@kwivajs/vercel`                        | Required                           |
| 21  | Logging                        | Log drain + correlation id                              | `@kwivajs/core`, `@kwivajs/vercel`       | Required                           |
| 22  | Metrics and alerts             | Vercel observability + OTEL                             | `@kwivajs/vercel`                        | Required                           |
| 23  | Secrets                        | Project env, encrypted secrets                          | `@kwivajs/vercel` CLI                    | Required                           |
| 24  | Previews                       | Preview Deployments + branch data                       | `@kwivajs/vercel`, `@kwivajs/neon`       | Required                           |
| 25  | Domains and TLS                | Cloudflare production domains; Vercel origin hosts only | `@kwivajs/cloudflare`, `@kwivajs/vercel` | Required                           |
| 26  | Edge security                  | Cloudflare WAF/rate limiting; Vercel origin hardening   | `@kwivajs/cloudflare`, `@kwivajs/vercel` | Required                           |
| 27  | Custom headers/redirects       | `vercel.json`                                           | `@kwivajs/vercel`                        | Required                           |
| 28  | Multi-tenancy                  | Tenant-scoped cache/storage prefixes                    | `@kwivajs/data`, `@kwivajs/core`         | Required when tenancy is enabled   |
| 29  | Typed client                   | Eden Treaty against deployed URL                        | `@kwivajs/client`                        | Required                           |
| 30  | AI Gateway                     | Optional LLM/embedding calls                            | new subpath after ADR                    | Deferred                           |
| 31  | Edge Config                    | Optional feature flags                                  | new subpath after ADR                    | Deferred                           |
| 32  | Queue service                  | Vercel Queues or Upstash QStash                         | `@kwivajs/jobs` after ADR                | Optional, spike in V0              |
| 33  | Web Analytics / Speed Insights | Client-side snippets                                    | `@kwivajs/vercel` config                 | Optional                           |
| 34  | Panel / ui-kit                 | M12 derivation                                          | `@kwivajs/panel`, `@kwivajs/ui-kit`      | Out of scope                       |

## Package decision — `@kwivajs/vercel`

Add one provider package. Do not create separate packages per Vercel service;
that would multiply the graph surface without adding a seam.

```text
packages/vercel/
  src/
    index.ts
    build/          index.ts, bundle.ts, config-file.ts, manifest.ts
    runtime/        index.ts, fetch-handler.ts, boot.ts, mcp-mount.ts, health.ts
    env/            index.ts, variables.ts, preflight.ts
    policy/         index.ts, headers.ts, firewall.ts, cron.ts
    config/         index.ts, vercel-config.ts
  package.json
  tsconfig.json
```

### Subpath exports

| Export                    | Purpose                                                     |
| ------------------------- | ----------------------------------------------------------- |
| `@kwivajs/vercel`         | Public facade and re-exports of stable contracts            |
| `@kwivajs/vercel/build`   | `defineVercelBuild`, bundle and `vercel.json` generation    |
| `@kwivajs/vercel/runtime` | `createVercelFetch`, memoized boot, MCP and health mounting |
| `@kwivajs/vercel/env`     | Env mapping and `preflightVercelEnv`                        |
| `@kwivajs/vercel/config`  | `VercelConfig` section types and validation                 |
| `@kwivajs/vercel/policy`  | Headers, redirects, cron triggers, firewall plan output     |

Every app-facing construct follows the factory rule: `defineVercelBuild`,
`defineVercelConfig`, `defineVercelHealth`, and the corresponding `make:`
generators ship together. Raw env reading and file writing stay internal.

### Dependency direction

```text
@kwivajs/cli  ->  @kwivajs/vercel  ->  @kwivajs/core
                                 ->  @kwivajs/http
                                 ->  @kwivajs/data
                                 ->  @kwivajs/storage
                                 ->  @kwivajs/search
                                 ->  @kwivajs/mcp
                                 ->  @kwivajs/jobs
                                 ->  @kwivajs/mail
                                 ->  @kwivajs/neon (branch helpers only)
```

`@kwivajs/vercel` never depends on `@kwivajs/cli`. No provider package depends on
the other in a way that closes a cycle. If branch provisioning needs shared
logic, put it in `@kwivajs/neon` and consume it one-way.

### Engine seal

- No `@vercel/*` import in `@kwivajs/vercel` unless a verified spike shows the
  build path needs a Vercel SDK. Build-time SDK use must be isolated in one
  `build/` file and added to the engine-import gate allowlist explicitly.
- `@vercel/blob` never appears anywhere. Blob access goes through
  `files-sdk/vercel-blob` inside `@kwivajs/storage`.
- `{ SQL } from "bun"` stays in `@kwivajs/data/dialect/bun-sql.ts`.
- `elysia`, `kysely`, `keyv`, and `@modelcontextprotocol/*` stay in their
  owning packages.

### Runtime contract

```ts
export interface VercelFetchOptions {
  readonly root: string;
  readonly config?: VercelConfig;
}

export interface VercelApp {
  readonly fetch: (request: Request) => Promise<Response>;
  readonly dispose: () => Promise<void>;
}

export function createVercelFetch(options: VercelFetchOptions): VercelApp;
```

The implementation caches the composed app on `globalThis`. `dispose()` exists
for tests and local `vercel dev` emulation; it is never called by the platform.

## Database contract

### URL split

| Variable                                                 | Used by                    | Notes                                        |
| -------------------------------------------------------- | -------------------------- | -------------------------------------------- |
| `DATABASE_URL`                                           | Runtime queries and search | Pooled/transaction URL from Neon             |
| `DATABASE_URL_DIRECT`                                    | Migrations and CI DDL      | Direct session URL, never used in a function |
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | Fallback only              | Prefer explicit URLs                         |

`src/config/database.ts` in a Vercel-targeted app:

```ts
export default {
  driver: "postgres",
  url: process.env.DATABASE_URL,
  pool: {
    max: 3,
    connectionTimeout: 5_000,
    idleTimeout: 10_000,
    maxLifetime: 30_000,
  },
};
```

Keep `max` small per instance. Warm reuse means a modest number of instances
can hold many connections; Neon's pooler absorbs the fan-out. Measure before
raising it.

### Migrations

- `kwiva vercel:migrate` runs in CI as a **pre-deploy step** against
  `DATABASE_URL_DIRECT`.
- Never run DDL from the fetch handler, from module top-level code, or during
  alias promotion.
- Use expand/contract: add nullable columns and new tables first, backfill,
  switch reads, switch writes, then remove old objects in a later release.
- Keep the existing migration runner's lock and idempotency behaviour; add a
  Vercel-specific wrapper that records deployment SHA and environment.
- Rollback promotes the previous deployment only. Schema stays forward-only.

### Search

- `search: { engine: "postgres", language: "english" }`.
- FTS indexes and any generated tsvector columns live in migrations owned by
  `@kwivajs/data`.
- No separate search service. Verify search queries against a real Neon
  branch in V3; PGLite parity alone is not sufficient.

### Tenancy

When tenancy is enabled, carry the tenant through request context into
Kysely's tenancy hooks, cache keys, and storage prefixes. Preview
environments use their own database branch, so a tenant id alone is not an
environment boundary.

## Cache, KV, search, storage, and MCP under Vercel

### Cache and KV

Production config must resolve to Redis:

```ts
// src/config/cache.ts
export default {
  driver: "redis",
  url: process.env.CACHE_URL,
  namespace: `kwiva:${process.env.KWIVA_ENV ?? "production"}:cache`,
};

// src/config/kv.ts
export default {
  driver: "redis",
  url: process.env.KV_URL ?? process.env.CACHE_URL,
  namespace: `kwiva:${process.env.KWIVA_ENV ?? "production"}:kv`,
};
```

The `postgres` Keyv driver is acceptable as a fallback when Redis is not
provisioned, but it puts cache traffic on the application database. The
preflight emits a warning for that case. `memory`, `file`, and `sqlite` drivers
fail the build in production because each instance would see a different
cache.

Tag invalidation in `@kwivajs/core` relies on shared driver state. Cross-instance
invalidation tests are mandatory in V4.

### Search

Same database as above. No platform service, no extra secret, no extra
network hop. The only Vercel-specific concern is that FTS index creation
happens in migrations, not at boot.

### Storage

```ts
// src/config/storage.ts
export default {
  default: "uploads",
  disks: {
    uploads: {
      driver: "vercel-blob",
      options: {
        // exact option key confirmed in V0
        token: process.env.BLOB_READ_WRITE_TOKEN,
      },
    },
  },
};
```

- The `vercel-blob` driver loads `files-sdk/vercel-blob` inside the sealed
  adapter in `@kwivajs/storage`.
- Uploads use Kwiva's `SignedUpload` contract. The provider maps it to Vercel
  signed URLs with short expiry, path prefixes, and `allowedContentTypes`.
  The client uploads directly to Blob; the function never proxies file bodies.
- Private files use signed GET URLs. Public files use the Blob CDN URL with
  cache headers emitted through `@kwivajs/vercel/policy`.
- Tenant-scoped storage prefixes come from the existing storage scoping rules.
- Asset names resolve through `assetUrl()` and the generated
  `KWIVA_ASSET_MANIFEST`, so a hashed client bundle works without app changes.

### MCP

- Mount `createMcpFetch()` from `@kwivajs/mcp` at `/mcp` inside the same function.
  It is not auto-mounted by `withApp`.
- Register `defineMcpTool`s from `src/app/mcp/tools/` in the custom composition
  root.
- Use `transport: "streamable"` with `auth: "bearer"`. Session auth needs
  affinity or shared session state; bearer auth is stateless. The existing
  validator already rejects `auth: "none"` for streamable HTTP.
- Put the bearer token in an encrypted Vercel secret, distinct per environment.
- Management MCP tools for Vercel itself are development-only. If they are
  ever exposed, normalize SDK calls through `@kwivajs/vercel` with explicit
  approval gates.

## Auth, mail, events, and realtime

### Auth

Kwiva remains the app-facing authority: signed-cookie sessions, password
reset, email verification, magic links, TOTP, recovery codes, API tokens,
PKCE OAuth, and password confirmation.

- Configure cookie `Secure`, `SameSite`, and domain for the Vercel hostname.
- Preview URLs get their own cookie domain and auth secrets; never share
  production session signing keys.
- Cloudflare WAF and rate limiting protect `/auth/*`, `/mcp`, and admin routes
  before requests reach the origin. Vercel Firewall may add allowlisting only.
  Either layer is a filter, not the auth authority.
- `@kwivajs/auth` (uncommitted follow-up work at the time of this
  plan) may coexist for platform-native JWT or preview testing. Do not share
  sessions automatically. Replacing Kwiva auth requires a separate ADR and
  migration plan.
- CSRF and origin checks must use the canonical deployment URL, not a wildcard
  preview hostname.

### Mail

- `@kwivajs/mail` owns the contract. Use `@kwivajs/mail-resend` for HTTP-based
  delivery in the first wave; it avoids SMTP egress questions on Vercel.
- `@kwivajs/mail-smtp` is supported after V0 verifies outbound SMTP from the
  chosen runtime. Keep provider API keys in encrypted env variables.
- Email verification and password reset links must build URLs from the
  request's canonical host or an explicit `APP_URL`, never from a preview
  fallback.

### Events

- `events.driver: "sync"` is the default for stateless requests.
- `queued` events are in-process only. They are safe when the work finishes
  inside the same request and unsafe when they represent durable work. Use the
  external queue from V7 for anything that must outlive the invocation.

### Realtime

- `api.ws()` uses Elysia's Bun-native WebSocket support. WebSocket upgrades on
  Vercel Functions are unproven and assumed unsupported.
- V6 provides an SSE transport from the fetch handler for one-way streams and
  documents an external pub/sub provider for multi-party realtime.
- Presence and channel state in `@kwivajs/http` stay Bun-dev-only until an
  external adapter exists. Do not silently degrade a working `api.ws()` route
  into a broken production route: fail the build when a Vercel-targeted app
  declares one without an explicit realtime mode.

## Jobs, scheduled work, and durable execution

`jobs.driver` currently accepts `"memory" | "pg-boss"`, and Croner is the
sealed scheduler. Both assume a process or worker that can run to completion;
neither makes a Vercel Function durable.

Target shape:

1. Vercel Cron fires an authenticated internal endpoint on a schedule, for
   example `/internal/cron/minute`.
2. The endpoint verifies a shared secret header and enqueues work through an
   external queue seam in `@kwivajs/jobs`.
3. A separate consumer — Vercel Queues, Upstash QStash, or a Redis-backed
   worker outside Vercel — invokes the app's job handler.
4. Croner remains the in-process scheduler for Bun dev and standalone builds.

Until the external queue seam exists, queued jobs are a non-goal for Vercel.
Do not pretend an in-memory queue is durable because Fluid compute sometimes
reuses an instance.

## Observability and health

- `/health/live`: process-level liveness, no dependency calls.
- `/health/ready`: short-timeout checks for Postgres, Redis, and Blob. Return
  structured dependency status and a non-2xx code when a required dependency
  is unavailable.
- All runtime logs go through `@kwivajs/core`'s evlog-backed logger. Attach
  `x-vercel-request-id` and `x-request-id` as correlation ids. No ad-hoc
  `console.log`.
- Export OpenTelemetry spans for request duration, DB queries, cache calls,
  storage calls, and MCP tool calls where the existing observability seams
  allow it.
- Configure log drains, function-duration and 5xx alerts, DB pool saturation
  alerts, ready-check alerts, and MCP error alerts.
- Enable Web Analytics and Speed Insights for the client bundle when the plan
  supports them.

## Edge security and platform policy

D2 assigns production edge policy to Cloudflare. The Vercel side is limited to
origin hardening:

- Cloudflare WAF, bot filtering, rate limiting, Access, domains, and TLS apply
  before requests reach the Vercel origin.
- Vercel Firewall rules may allowlist the Cloudflare origin and block direct
  origin access to `/auth/*`, `/admin/*`, and `/mcp`. They do not replace WAF,
  bot filtering, or public rate limiting.
- Custom security headers in `vercel.json`: HSTS, `X-Content-Type-Options`,
  `Referrer-Policy`, frame ancestors. Use CSP only after validating the client
  bundle and Blob CDN domains.
- Redirects and rewrites in `vercel.json`; SPA fallback points at the function
  entry.
- Vercel domains and TLS certificate state are recorded for the origin only;
  Cloudflare remains the canonical hostname and TLS terminator.
- Cloudflare Access protects non-public previews; Kwiva remains the app-facing
  auth authority.
- Secrets are encrypted project env variables referenced by name. No secrets
  in `vercel.json`, client bundles, or the repo.

`@kwivajs/vercel/policy` owns origin policy and generated config;
`@kwivajs/cloudflare` owns edge policy. App code never imports Vercel or
Cloudflare SDKs to set a header, firewall rule, or WAF rule.

## Build pipeline

```text
kwiva vercel:build
  1. preflightVercelEnv(config, env)          -> fail on unsafe drivers/secrets
  2. loadAppConfig(root)                      -> validate all config sections
  3. compose the app through the shared root  -> models, services, MCP tools
  4. Bun.build({ entrypoints, target, ... })  -> one function entry
  5. generate api/index                       -> export fetch
  6. generate vercel.json                     -> build, output, rewrites, cron,
                                                 headers, regions, maxDuration
  7. copy client assets and write manifest    -> KWIVA_ASSET_MANIFEST
  8. emit build report                        -> route count, bundle size, env hash
```

The build is deterministic for a given commit and env hash. Bundle size and
route counts go into the build report so a regression is visible before
deploy. The `api/` directory contains only the generated entry; every real
module stays outside it so Vercel builds one function.

## Deployment ownership and CLI

Commands mirror the existing provider CLI surface:

| Command                              | Owner             | Behaviour                                                |
| ------------------------------------ | ----------------- | -------------------------------------------------------- |
| `kwiva make:vercel`                  | `@kwivajs/cli`    | Scaffold config and entrypoints                          |
| `kwiva vercel:build`                 | `@kwivajs/vercel` | Produce function bundle and `vercel.json`                |
| `kwiva vercel:status`                | `@kwivajs/vercel` | Show linked project, env, domains, last deployment       |
| `kwiva vercel:deploy:plan`           | `@kwivajs/vercel` | Print changes, migrations, and env diff without applying |
| `kwiva vercel:deploy`                | `@kwivajs/vercel` | Deploy a prebuilt artifact                               |
| `kwiva vercel:migrate`               | `@kwivajs/vercel` | Run migrations against `DATABASE_URL_DIRECT`             |
| `kwiva vercel:preview:create NAME`   | `@kwivajs/vercel` | Create branch-scoped preview resources                   |
| `kwiva vercel:preview:delete NAME`   | `@kwivajs/vercel` | Tear down preview resources                              |
| `kwiva vercel:env:pull ENV`          | `@kwivajs/vercel` | Pull redacted env template                               |
| `kwiva vercel:env --check`           | `@kwivajs/vercel` | Fail on missing or unsafe config                         |
| `kwiva vercel:logs`                  | `@kwivajs/vercel` | Stream function logs with correlation ids                |
| `kwiva vercel:promote DEPLOYMENT_ID` | `@kwivajs/vercel` | Promote an immutable deployment                          |

The CLI stays thin: argument parsing, output formatting, and delegation only.

## Previews

Each preview gets:

- its own Vercel origin URL; the Cloudflare preview hostname is the canonical
  URL unless C4 confirms explicit exposure of the Vercel URL;
- a Neon branch from `docs/integrations/neon.md`, with its own
  `DATABASE_URL` and `DATABASE_URL_DIRECT`;
- a Blob path prefix, for example `preview/<sha>/`;
- a Redis namespace, for example `kwiva:preview:<sha>:cache`;
- distinct auth secrets and MCP bearer token;
- migrations applied by CI before traffic is routed.

Preview data is never a copy of production. Use seeded fixtures. Use
`VERCEL_ENV` and `VERCEL_GIT_COMMIT_SHA` to derive namespaces automatically.

## Architecture principles

1. One fetch entry per app. No one Function per route.
2. Boot once per warm instance; request work stays request-scoped.
3. Production state is external: Postgres, Redis, Blob.
4. Configuration is validated before deploy, not on first request.
5. Migrations are separate, forward-only, and expand/contract.
6. Engines stay sealed in their owning package.
7. Provider SDK calls stay inside `@kwivajs/vercel`.
8. Cloudflare edge policy and Vercel origin policy filter; Kwiva auth decides.
9. Preview environments are isolated by data, not just by hostname.
10. Deployment artifacts are immutable; rollback is alias promotion.
11. Anything durable needs an external service, not a warm instance.
12. Every factory ships with a `make:` generator.

## ADRs required before implementation

ADR-0025 is the accepted numbering registry
(`docs/framework/adr/ADR-0025-adr-numbering-registry.md`). This plan owns
ADR-0039 through ADR-0049. Do not hard-code ADR numbers in implementation code.

| Topic              | Decision needed                                                   |
| ------------------ | ----------------------------------------------------------------- |
| Vercel Bun runtime | Bun as production target; Node fallback requires an ADR amendment |
| Provider boundary  | `@kwivajs/vercel` owns build, runtime, env, and policy            |
| Production data    | Pooled Neon URL at runtime, direct URL in CI, no PGLite           |
| Shared state       | Redis required in production; memory/file fail the build          |
| Blob adapter       | Signed uploads through the existing `vercel-blob` driver          |
| MCP auth           | Streamable HTTP with bearer auth; no session affinity             |
| Durable work       | Cron trigger plus external queue; separate queue engine ADR       |
| Realtime           | SSE fallback; WebSocket routes are dev-only until proven          |
| Edge policy        | Cloudflare owns edge policy; Vercel origin policy only            |
| Assets             | Manifest-driven hashed assets in static output                    |
| Optional AI/flags  | AI Gateway and Edge Config seams only with a concrete use case    |

## Phase V0 — Spikes and ADRs

**Goal:** replace every `[spike]` item in Source basis with a measured answer
and lock the ADRs.

### Changes

- Deploy a minimal Bun Function with `export const fetch` and confirm the entry
  shape, regions, `maxDuration`, memory, and Fluid reuse.
- Connect it to Neon with `{ SQL } from "bun"` and run a real query.
- Run the same probe with `elysia.handle(request)` to confirm streaming and
  response shapes.
- Probe WebSocket upgrade and record the platform response.
- Confirm `files-sdk/vercel-blob` option keys and token env name.
- Probe Vercel Queues, Edge Config, and AI Gateway availability; mark each
  optional or deferred.
- Correct `docs/research/08-bun.md:35`.
- Write `docs/integrations/vercel.md` decisions into the ADR set.

**Review stop V0:** show the capability matrix, probe code, measured limits,
and signed ADR list. If Bun.SQL is not viable, stop and re-plan R1 before V1.

**Exit criteria**

- Runtime, DB, Blob, cache, realtime, and queue answers recorded.
- ADRs accepted or explicitly deferred.
- No implementation code depends on an unverified assumption.

## Phase V1 — Provider package and guardrails

**Goal:** create `@kwivajs/vercel` without breaking any repository gate.

### Changes

- Add the package with `index.ts` in every domain folder.
- Add subpath exports from the Package decision table.
- Add `VercelConfig`, `defineVercelConfig`, and `make:vercel-config`.
- Add CLI command stubs that delegate to the provider.
- Add graph edges: `@kwivajs/cli -> @kwivajs/vercel`, provider to core/http/data/
  storage/search/mcp/jobs/mail/neon only.
- Update barrel-surface snapshot additively; update engine-import allowlist
  only if a build-time SDK is genuinely required.

### Gates

- `engine-imports.test.ts`, `graph.test.ts`, `barrel-surface.test.ts`,
  `size-budget.test.ts`, `folder-convention.test.ts`.
- `bun run ci` from a clean `dist/`.
- Functionality suite: `bun test test/functionality/ --path-ignore-patterns="archive"`.

**Changeset:** `minor` for `@kwivajs/vercel`, `minor` for `@kwivajs/cli`.

**Review stop V1:** show graph diff, new exports, and a clean gate run.

## Phase V2 — Build pipeline and fetch entry

**Goal:** one Vercel Function serving every route.

### Changes

- Implement `createVercelFetch`, `globalThis` boot memoization, and `dispose()`.
- Implement `defineVercelBuild`, Bun.build invocation, `api/index` emission,
  and `vercel.json` generation.
- Add rewrites for SPA fallback, cache headers for hashed assets, regions,
  and `maxDuration`.
- Wire `KWIVA_ASSET_MANIFEST` into the generated output.
- Add a dev/prod parity suite: identical Requests through `server.start()` and
  through the Vercel fetch shim.

### Gates

- Parity tests for GET, POST, validation errors, 404, auth failures, and one
  streaming response.
- `vercel build` succeeds locally; `vercel dev` smoke passes.
- No second Function is created from `api/`.

**Changeset:** `minor` for `@kwivajs/vercel`.

**Review stop V2:** show `api/index`, generated `vercel.json`, build report,
and parity results.

## Phase V3 — Database, pooling, migrations, and search

**Goal:** production data path with no cold-start DDL.

### Changes

- Add `preflightVercelEnv` rules for `DATABASE_URL`, direct URL, and driver.
- Provision Neon via `vercel install neon`; inject pooled and direct URLs.
- Add `kwiva vercel:migrate` with deployment SHA recording.
- Add FTS migration checks and a real-Neon search integration suite.
- Document pool sizing under Fluid compute.

### Gates

- Migration runs against a Neon branch, not only PGLite.
- Cold-start timing measured; no DDL during boot or promotion.
- 50 concurrent invocations stay under the connection ceiling.
- FTS query parity between PGLite and Neon.

**Changeset:** `minor` for `@kwivajs/vercel`, `minor` for `@kwivajs/data` if the
migration runner gains a provider hook.

**Review stop V3:** show migration plan, env wiring, and load test output.

## Phase V4 — Storage, cache, KV, and preview isolation

**Goal:** no instance-local state in production.

### Changes

- Map storage config to the `vercel-blob` driver and signed upload contract.
- Add CDN-enforced content-type and size constraints to generated signed URLs.
- Add Redis cache/KV config, per-environment namespaces, and preflight
  failures for memory/file/sqlite drivers.
- Add cross-instance cache visibility and tag invalidation tests.
- Implement preview Blob prefixes and Redis namespaces.
- Verify private-file signed GET URLs and public-file cache headers.

### Gates

- Upload/download round-trip through signed URLs.
- Cache write in instance A visible in instance B.
- Preflight fails on unsafe drivers and missing token.
- Engine seal passes with no direct Blob SDK import.

**Changeset:** `minor` for `@kwivajs/vercel`, `minor` for `@kwivajs/storage` if the
signed-upload contract needs an additive option.

**Review stop V4:** show storage/KV config, signed-URL flow, and isolation
tests.

## Phase V5 — Auth, mail, and events

**Goal:** identity and messaging work on Vercel without moving authority to the
platform.

### Changes

- Add canonical URL handling for cookies, CSRF, and email links.
- Add env mapping for mail provider keys; prefer `mail-resend` HTTP transport.
- Verify SMTP egress before enabling `mail-smtp`.
- Document `@kwivajs/auth` coexistence with no automatic session
  sharing.
- Add edge policy inputs for `/auth/*` in `@kwivajs/vercel/policy`.
- Document which `events` drivers are request-safe.

### Gates

- Sign-in, reset, verification, and MFA flows against a preview URL.
- Link generation uses the canonical host.
- Rate limiting on auth routes verified in preview.
- No production secret reused in preview.

**Changeset:** `minor` for `@kwivajs/vercel`; `minor` for `@kwivajs/auth` or
`@kwivajs/mail` only for additive provider-facing options.

**Review stop V5:** show auth flow evidence and mail delivery in preview.

## Phase V6 — MCP and API security

**Goal:** expose MCP tools on the same function, statelessly and safely.

### Changes

- Mount `createMcpFetch` at `/mcp`; register tools in the custom root.
- Configure `transport: "streamable", auth: "bearer"`.
- Add per-environment bearer secrets and rotation instructions.
- Add firewall and rate-limit rules for `/mcp`.
- Add management-tool guardrails: development-only, approval-gated.

### Gates

- `tools/list` and `tools/call` succeed with a token.
- 401 without a token; no session affinity required.
- MCP error taxonomy preserved through the function shim.
- Preflight rejects `transport: "streamable"` with `auth: "none"`.

**Changeset:** `minor` for `@kwivajs/vercel`, `minor` for `@kwivajs/mcp` if the
mount contract gains an additive option.

**Review stop V6:** show MCP smoke and negative auth tests.

## Phase V7 — Jobs, Vercel Cron, and durable work

**Goal:** scheduled and queued work without relying on warm instances.

### Changes

- Add `/internal/cron/:schedule` endpoint with shared-secret verification.
- Generate Vercel Cron triggers in `vercel.json`.
- Define an external queue seam in `@kwivajs/jobs`; choose Vercel Queues or
  Upstash QStash after the V0 spike, with an ADR amendment.
- Keep Croner as the Bun dev scheduler.
- Add idempotency keys and retry/dead-letter documentation.
- Fail the build when a Vercel-targeted app queues work without an external
  driver.

### Gates

- Cron fires on schedule in preview; endpoint rejects unsigned calls.
- A queued job survives an instance restart.
- Retry and dead-letter behaviour measured.
- No in-memory-only job path silently accepted in production.

**Changeset:** `minor` for `@kwivajs/jobs`, `minor` for `@kwivajs/vercel`.

**Review stop V7:** show cron trace, queue trace, and restart survival.

## Phase V8 — Realtime, static assets, and client

**Goal:** ship the full HTTP and client surface, with honest realtime limits.

### Changes

- Add SSE transport for one-way streams through the fetch handler.
- Fail the build on undeclared `api.ws()` routes in Vercel mode.
- Document external pub/sub options for multi-party realtime.
- Generate static output and the hashed asset manifest.
- Add SPA rewrite, cache headers, and optional Web Analytics / Speed Insights.
- Verify the Eden Treaty client against the deployed URL.

### Gates

- SSE stream completes under `maxDuration`.
- Hashed assets resolve through `assetUrl()` with no 404s.
- Client type-checks against the deployed route manifest.
- WS declaration produces either an explicit realtime mode or a build error.

**Changeset:** `minor` for `@kwivajs/vercel`, `minor` for `@kwivajs/http` only if
an additive realtime mode is introduced.

**Review stop V8:** show SSE trace, asset manifest, and client smoke.

## Phase V9 — Health, observability, edge policy, and domains

**Goal:** know when the deployment is healthy and control who reaches it.

### Changes

- Add `/health/live` and `/health/ready` with dependency pings and timeouts.
- Propagate Vercel correlation ids into the Kwiva logger.
- Configure log drains, OTel export, dashboards, and alerts.
- Generate security headers, redirects, WAF/rate-limit plan, bot filtering,
  preview access protection, and custom domains with TLS checks.
- Document secret rotation and alert ownership.

### Gates

- Synthetic smoke passes after every deploy.
- Alerts fire in preview when a dependency is disabled.
- Logs contain correlation ids and no ad-hoc console output.
- Domain TLS status is visible in `kwiva vercel:status`.

**Changeset:** `minor` for `@kwivajs/vercel`.

**Review stop V9:** show dashboards, alert firing, and generated policy config.

## Phase V10 — Example deployment, release, and gap closure

**Goal:** prove the whole path on a real Kwiva example and publish the docs.

### Changes

- Deploy `docs/example/help-desk.md` as the primary reference app; it already
  uses the custom composition root that `withApp` cannot yet provide.
- Deploy `examples/todo-app-m4-m7` as the small parity app.
- Add CI: typecheck -> package tests -> `bun run ci` -> `vercel build` ->
  preview deploy -> smoke -> promote.
- Add rollback drill in preview.
- Close or track the deferred items: AI Gateway, Edge Config, WebSocket
  adapter, `withApp` boot gaps, Node fallback dialect.
- Add a changeset for every changed public package; consume changesets in a
  single release cycle consistent with the 0.2.0 release.

### Gates

- Pipeline green twice in succession.
- Rollback drill succeeds with no DB change.
- All ADRs and open decisions have an owner.
- `docs/integrations/vercel.md` matches the shipped surface.

**Changeset:** release cycle covering `@kwivajs/vercel`, `@kwivajs/cli`, and any
additively changed packages.

**Review stop V10 / final:** full gate run, docs review, and example walkthrough.

## Example deployment — help-desk

This walkthrough is the primary reference. Commands and APIs are proposed
surfaces from V1 through V9. The full application plan is
`docs/example/help-desk.md`.

### Topology

```text
help-desk on Vercel
  api/index             generated fetch entry -> server.handle()
  src/config/*          plain config sections, no factories
  src/bootstrap/*       custom composition root (services + M11 sections)
  src/app/*             defineController / defineService / defineMcpTool
  client/               Eden Treaty typed client
  Neon branch           pooled + direct URLs, FTS indexes
  Upstash Redis         cache + KV namespaces
  Vercel Blob           attachments, signed uploads
  Vercel Cron           scheduled SLA checks -> external queue
```

### Add the dependency

```bash
bun add @kwivajs/vercel
```

### Add provider config

```ts
// src/config/vercel.ts
import { defineVercelConfig } from "@kwivajs/vercel/config";

export default defineVercelConfig({
  runtime: "bun",
  regions: ["iad1"],
  maxDuration: 30,
  staticOutput: "dist/client",
  health: { ready: true },
  mcp: { path: "/mcp", auth: "bearer" },
  realtime: "sse",
});
```

### Change database, cache, storage, and search config

```ts
// src/config/database.ts
export default {
  driver: "postgres",
  url: process.env.DATABASE_URL,
  pool: { max: 3 },
};

// src/config/cache.ts
export default {
  driver: "redis",
  url: process.env.CACHE_URL,
  namespace: `kwiva:${process.env.KWIVA_ENV ?? "production"}:cache`,
};

// src/config/kv.ts
export default {
  driver: "redis",
  url: process.env.KV_URL ?? process.env.CACHE_URL,
  namespace: `kwiva:${process.env.KWIVA_ENV ?? "production"}:kv`,
};

// src/config/storage.ts
export default {
  default: "attachments",
  disks: {
    attachments: {
      driver: "vercel-blob",
      options: { token: process.env.BLOB_READ_WRITE_TOKEN },
    },
  },
};

// src/config/search.ts
export default { engine: "postgres", language: "english" };
```

### Make the example server provider-aware

```ts
// src/bootstrap/server.ts (Vercel branch)
import { createVercelFetch } from "@kwivajs/vercel/runtime";
import { composeHelpDesk } from "./composition";

const app = createVercelFetch({
  root: import.meta.dir,
  compose: composeHelpDesk,
});

export const fetch = app.fetch;
```

Keep the existing Bun dev entry with `server.start()` and `import.meta.main`.
Both entries share `composeHelpDesk`, so the route table, services, and MCP
tools are identical.

### Generate and build

```bash
bun x kwiva vercel:env --check
bun x kwiva vercel:build
```

Generated files:

```text
api/index.js              export const fetch = ...
vercel.json               build, output, rewrites, headers, cron, regions
dist/client/**            hashed client bundle
dist/.kwiva-assets.json   KWIVA_ASSET_MANIFEST target
```

### Provision and deploy

```bash
vercel link
vercel install neon          # injects DATABASE_URL and DATABASE_URL_DIRECT
vercel env add CACHE_URL
vercel env add KV_URL
vercel env add BLOB_READ_WRITE_TOKEN
vercel env add MCP_BEARER_TOKEN
bun x kwiva vercel:migrate
vercel deploy --prebuilt
```

### Deploy a preview

```bash
bun x kwiva vercel:preview:create pr-123
bun x kwiva vercel:migrate --env preview
bun x kwiva vercel:deploy --env preview
```

The preview uses its own Neon branch, Blob prefix, Redis namespace, and auth
secrets.

### Verify the deployment

```bash
curl -s https://<deployment>/health/live
curl -s https://<deployment>/health/ready
bun test examples/help-desk/test/vercel-smoke.test.ts
bun x kwiva vercel:logs --follow
```

### Promote and roll back

```bash
bun x kwiva vercel:promote <deployment-id>     # forward
bun x kwiva vercel:promote <previous-id>       # rollback, no DB change
```

## Cross-cutting gates and verification

### Engine-seal map

| Engine                                                 | Only allowed in                               |
| ------------------------------------------------------ | --------------------------------------------- |
| `elysia`                                               | `@kwivajs/http`                               |
| `kysely`, `@electric-sql/pglite`, `{ SQL } from "bun"` | `@kwivajs/data/dialect/*`                     |
| `keyv` and adapters                                    | `@kwivajs/core`                               |
| `files-sdk` and subpaths                               | `@kwivajs/storage`                            |
| `@modelcontextprotocol/*`                              | `@kwivajs/mcp`                                |
| Vercel SDKs, if any                                    | one declared file in `@kwivajs/vercel/build/` |

App code imports only `@kwivajs/*`.

### Dependency graph

- `@kwivajs/cli -> @kwivajs/vercel`; never the reverse.
- Core keeps zero `@kwivajs/*` dependencies.
- `KNOWN_UNUSED` may only shrink.
- No cycle closes through `@kwivajs/neon` or any other provider.

### Bundle gates

- One function per app.
- File ≤400 lines, non-test function ≤80 lines.
- Bundle size and route count recorded in the build report.
- Generated `api/` contains no business logic.

### Dual-runtime parity

- Same Request against dev `server.start()` and Vercel fetch shim.
- Same route manifest, same validation errors, same auth failures.
- Same MCP tool list.
- Same model IR; no provider-specific model shape.

### Release gates

- `bun run ci` from a clean `dist/`.
- `bun test test/functionality/ --path-ignore-patterns="archive"`.
- Example suites: m2, m3, and m4-m7 parity.
- Changesets consumed in one release cycle.
- No uncommitted gate baselines weakened by this work.

### Definition of done for each wave

A wave is done when its Changes are implemented, its Gates pass, its
Changeset is added, its Review stop is shown, and its Exit criteria are met.
No wave starts on an unverified assumption from a previous wave.

## Risks and mitigations

| Risk                                        | Severity | Mitigation                                                         |
| ------------------------------------------- | -------- | ------------------------------------------------------------------ |
| Bun runtime lacks Bun.SQL egress on Vercel  | Critical | V0 probe; if blocked, re-plan R1 before any build code             |
| Cold-start connection storms                | High     | Pooled URL, small per-instance pool, memoized boot, Fluid reuse    |
| Memory cache/KV silently used in production | High     | Fail-closed preflight and cross-instance tests                     |
| DDL at boot or during promotion             | High     | Separate CI migration step; expand/contract only                   |
| WebSocket routes silently broken            | Medium   | Build-time failure unless an explicit realtime mode is set         |
| MCP session auth needs affinity             | Medium   | Bearer-only in production                                          |
| Preview environments share data             | Medium   | Branch-scoped Neon, Blob prefix, Redis namespace, separate secrets |
| Jobs exceed `maxDuration`                   | Medium   | External queue seam; no queued jobs until V7                       |
| Blob token scope too broad                  | Medium   | Short-lived signed URLs, path prefixes, content-type constraints   |
| Edge policy diverges from Kwiva auth        | Medium   | Edge filters only; Kwiva remains authority                         |
| Scope creep into AI/flags                   | Low      | ADR-gated deferral in the inventory                                |
| Stale research misleads future work         | Low      | Correct `docs/research/08-bun.md` in V0                            |

## Production checklist coverage

| Checklist item                        | Wave       |
| ------------------------------------- | ---------- |
| Runtime and entry point               | V0, V2     |
| Database, pool, migrations, search    | V3         |
| Cache, KV, storage, previews          | V4         |
| Auth, mail, events                    | V5         |
| MCP and API security                  | V6         |
| Jobs and scheduled work               | V7         |
| Realtime, assets, client              | V8         |
| Health, logs, metrics, alerts         | V9         |
| Edge policy, domains, secrets         | V9         |
| Example, CI, rollback, release        | V10        |
| Engine seals, graph, bundles, barrels | Every wave |

## Non-goals

- PGLite in production.
- `@vercel/*` imports in app code or in the wrong package.
- Replacing Kwiva auth with a Vercel-native identity product.
- Running the full app on the Edge runtime; Edge is only for policy and static
  delivery.
- WebSocket upgrades inside Vercel Functions until a spike proves support.
- In-memory-only jobs or events treated as durable.
- Schema downgrades or automatic DB rollback.
- Building `@kwivajs/panel`, `@kwivajs/ui-kit`, AI Gateway, or Edge Config
  integrations in these waves.
- One Vercel Function per route.

## Execution order

```text
V0 -> V1 -> V2 -> V3 -> V4 -> V5 -> V6 -> V7 -> V8 -> V9 -> V10
```

V0 is a hard gate. V1 and V2 establish the package and entry; V3 and V4 make
state external; V5 through V9 layer policy and operations; V10 proves the whole
path on the help-desk example. Do not parallelize V3 with V2: the data path
determines the build-time env contract.

## Open decisions

- Does the target Vercel plan expose Bun Functions with Bun.SQL egress in the
  required region? (V0)
- Is Node a supported fallback, and if so does `@kwivajs/data` gain a
  `postgres.js` dialect and ADR? (V0, deferred)
- Is the Vercel Bun function entry `export const fetch` or a default object?
  (V0)
- Which queue service backs durable jobs: Vercel Queues, Upstash QStash, or a
  Redis worker outside Vercel? (V0, V7)
- Is WebSocket upgrade support available, or is SSE plus an external provider
  the permanent answer? (V0, V8)
- Are AI Gateway and Edge Config needed for a concrete app before M12? (V10)
- How are ADR numbers allocated given the conflict recorded in
  `docs/features/cloud.md` §3.6? (V0)
- Does `@kwivajs/vercel` need a build-time Vercel SDK, or is generated
  `vercel.json` plus the Vercel CLI sufficient? (V1)
