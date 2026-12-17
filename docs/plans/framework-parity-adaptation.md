# Plan — framework parity: adapting Laravel, NestJS, Elysia, Hono, Nitro & H3

**Status**: In progress · **Date**: 2026-12-16 (W1 and W7 implemented; W2/W4 largely landed in a parallel session)
**Research inputs**: exhaustive inventories of Laravel 13.x, NestJS 12.x, Elysia 1.4/2 RC, Hono 5.x, Nitro 3.x and H3 2.x compiled 2026-12-15. The durable register is §6; the condensed mappings are Appendices A (Laravel), B (NestJS) and C (Elysia/Hono/Nitro/H3). Laravel is already a DX reference in `docs/research/11-laravel.md`; this plan extends that research to the full feature surface and adds the other five frameworks.
**Related docs**: `docs/framework/07-feature-catalog.md`, `docs/framework/06-package-map.md`, `docs/framework/03-architecture-overview.md`, `docs/framework/adr/ADR-0025-adr-numbering-registry.md`, `docs/plans/modules.md`, `docs/features/panel.md`, `docs/features/cloud.md`, `docs/integrations/vercel.md`.
**Scope**: framework constructs, config sections/facades, provider-adapter packages, CLI commands, docs, tests and gates. Nothing already shipped is rebuilt; every item is either a new surface or an explicit coordination point with Panel/cloud.
**Sequence**: W1 can start immediately. W2 and W4 items marked `[Panel]` coordinate with M12. W3 and W6 are demand-driven and need an ADR before any engine is added. W7 is the server-framework batch and shares HTTP code paths with W1/W4, so it is scheduled alongside them rather than after W6.
**ADR**: any new engine or durable decision takes a number from the ADR-0025 registry. A number is accepted only when its ADR file exists.

---

## 1. Goal

Turn the six-framework research into an executable, reviewable backlog that:

1. records every capability of all six frameworks against Kwiva's current surface;
2. classifies each as already covered, adaptable, or rejected;
3. gives every adaptable item a shape that obeys Kwiva's rules (`defineX` + `make:`, or config section, or provider adapter, or plain helper);
4. sequences the work so early waves strengthen ordinary apps and later waves are demand-driven;
5. defines the gates that keep the engine seals, the acyclic graph and the frozen model IR intact.

## 2. The finding

Kwiva already covers the large majority of all six frameworks' runtime surfaces. Laravel and NestJS define the application surface; Elysia, Hono, Nitro and H3 define the server surface. Between them they cover HTTP routing and middleware, validation, auth and authorization, models and migrations, queues and scheduling, events, mail, storage, cache, realtime, OpenAPI, CLI generators and testing. Kwiva has an equivalent for nearly all of it.

The adaptable remainder clusters into seven themes:

- **A. Outbound and platform HTTP** — HTTP client, security headers/compression, health checks, raw body, signed routes, maintenance mode, versioning, idempotency.
- **B. Multi-channel messaging** — notifications, webhooks, extra mail and broadcast transports.
- **C. Product and SaaS primitives** — feature flags, billing, audit log, settings, image processing.
- **D. Search and vector data** — pgvector, hybrid search, REST query contract, search-engine drivers.
- **E. Distributed reliability and observability** — broker transports, BullMQ, locks, circuit breakers, OTel/APM, CQRS.
- **F. Developer experience and ops** — REPL, browser E2E, client-side precognition, PDF/spreadsheet, JSON:API, media library, backups.
- **G. Server quality** (Elysia/Hono/Nitro/H3) — route rules, HTTP caching, security/response middleware, static assets, proxy helpers, KV namespaces, prerendering, agent-friendly CLI.

NestJS contributes structure more than features: module boundaries, a transport-agnostic pipeline, a first-class microservice driver model, schema-first validation (NestJS 12 now uses Standard Schema, converging on Kwiva's contract system), and a strong official-package pattern. Its decorator/metadata DI machinery, RxJS interceptors and ORM zoo are explicitly rejected; Kwiva's folder discovery, async iterators and single Kysely data layer are the deliberate replacements.

The server-framework batch is different in kind: Elysia, Hono, Nitro and H3 all live in the HTTP/server layer Kwiva already owns, so coverage is even higher. They converge on web-standard `Request`/`Response`, an event/context object, middleware wrapping, Standard Schema validation, streaming/SSE/WebSocket, static assets, proxy helpers and route rules. What remains adaptable is a short server-quality backlog rather than new product areas. Elysia is the documented HTTP engine (ADR-0011), but the current `@kwivajs/http` is Bun.serve-native with no Elysia dependency, so Elysia is mapped as a reference and W0-05 reconciles the record.

## 3. Decision rules

Every register item resolves to exactly one shape:

| Shape                     | When                                                                           | Required artifacts                                                                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **C — construct**         | App code declares the unit (`defineX`).                                        | Factory + types, default folder in `DEFAULT_FOLDERS`, `kwiva make:x`, catalog entry, package-map entry, owning doc, tests, barrel snapshot, changeset. This is the catalog's "definition of done".     |
| **S — section/facade**    | Configuration or a process singleton, like `storage`, `cache`, `kv`, `client`. | Section type + validator, `src/config/<name>.ts` example, boot initializer in `applyConfigSections`, env refs only (`checkEnvRefs`), facade/helper exports, tests, docs, changeset.                    |
| **A — provider adapter**  | An external service/engine selected by config.                                 | New `@kwivajs/<concern>-<provider>` package, engine sealed inside it, installer/registration function, config selection, graph-gate edge, package map, docs, changeset. Never an app-facing `defineX`. |
| **H — helper/middleware** | A function or pipeline step with no declaration.                               | Exported helper or built-in middleware, tests, doc section, changeset.                                                                                                                                 |

Rejection rules: no decorator-driven DI, no metadata reflection, no RxJS, no second ORM, no non-Postgres primary store, no new engine without an ADR, no cycle in the package graph, no core `@kwivajs/*` dependency, no model-IR change that is not additive, and no app-facing construct without a generator.

## 4. Coverage: what not to rebuild

This table exists so no task re-implements a shipped feature. Each row is covered today; details live in `07-feature-catalog.md` and `06-package-map.md`.

| Area                                           | Laravel                                                 | NestJS                                                       | Kwiva                                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Web server, routing, groups, prefixes, binding | Routing, middleware, controllers, groups                | Controllers, decorators, global prefix, versioning (partial) | `defineController`/`defineRoute`, groups, `bind`, `name`, modules                                     |
| Middleware and request pipeline                | Middleware, terminable middleware                       | Middleware, guards, interceptors, pipes, filters             | `defineMiddleware`, policies/gates, `defineContract`, `KwivaError`, `onError`                         |
| Validation                                     | Form requests, rule objects                             | `ValidationPipe`, Standard Schema pipe                       | `defineContract` + Standard Schema (Valibot default)                                                  |
| DI and composition                             | Container, providers, facades                           | Modules, providers, custom providers, scopes                 | Kernel, config-section providers, boot/request scopes, `defineModule`                                 |
| Auth and sessions                              | Guards, Sanctum, Fortify, Socialite, 2FA                | `@nestjs/authentication`, Passport                           | Better Auth behind `@kwivajs/auth`                                                                    |
| Authorization                                  | Gates, policies                                         | `@nestjs/authorization`, CASL (ecosystem)                    | `definePolicy`, `defineGate`, `can`/`authorize`/`whereCan`, BA permission bridge                      |
| Data and relations                             | Query builder, Eloquent, migrations, seeders, factories | TypeORM/Prisma/Mongoose integrations                         | `defineModel`, typed builder, relations, `with`, scopes, soft deletes, migrations, seeders, factories |
| Transactions                                   | Manual/closure, after-commit                            | Via ORM integrations                                         | `context.db.transaction`, nested reuse, after-commit hooks, outbox stores                             |
| Cache and KV                                   | Cache stores, tags, locks (partial)                     | `@nestjs/cache-manager`                                      | `getCache()`/`getKv()`, tags, `wrap`, single-flight, tenant prefixes                                  |
| Queues and jobs                                | Queue, chains, batches, middleware, Horizon             | `@nestjs/bullmq`, flows                                      | `defineJob`, chains, batches, middleware, unique, failed registry, worker, metrics                    |
| Scheduling                                     | Scheduler, cron, sub-minute                             | `@nestjs/schedule`                                           | `defineTask`, cron parser, scheduler, timezone, `withoutOverlapping`                                  |
| Events and broadcasting                        | Events, listeners, subscribers, channels, Reverb/Echo   | `@nestjs/event-emitter`, WS gateways                         | `defineEvent`, `defineListener`, `defineSubscriber`, channels, presence, client hooks                 |
| Mail                                           | Mailables, Markdown, transports                         | `@nestjs/mail`                                               | `defineMail`, Markdown, attachments, SMTP/Resend/memory/console                                       |
| File storage                                   | Disks, uploads, signed URLs                             | `@nestjs/storage`                                            | `storage` disks, signed URLs/uploads, tenant prefixes, fakes                                          |
| Search                                         | Scout, database full-text                               | Elasticsearch module                                         | Postgres FTS on models, ranking, snippets, `searchAcross`, reindex                                    |
| OpenAPI                                        | None official                                           | `@nestjs/swagger`                                            | Contracts → OpenAPI + Scalar docs                                                                     |
| Typed client                                   | Wayfinder, Ziggy                                        | —                                                            | `client` singleton + data hooks, route-tree codegen                                                   |
| UI and pages                                   | Blade, Livewire, Inertia, Folio                         | MVC view engines, SSR recipes                                | `definePage`, layouts, islands, soft navigation, hydration                                            |
| Realtime                                       | Broadcasting, SSE                                       | WebSockets, SSE, GraphQL subscriptions                       | WS routes, presence, SSE streaming                                                                    |
| CLI and generators                             | Artisan, `make:*`                                       | `nest` CLI, schematics                                       | `kwiva` CLI, `make:*`, `defineCommand`                                                                |
| Testing                                        | PHPUnit, Pest, fakes, factories                         | `@nestjs/testing`, Jest/Vitest, supertest                    | `@kwivajs/testing`, `withApp`, in-process client, PGLite, fakes                                       |
| Workflows                                      | (no first-party)                                        | `@nestjs/workflows`, Temporal                                | `defineWorkflow` over OpenWorkflow                                                                    |
| MCP / AI tooling                               | Laravel MCP                                             | `@nestjs/mcp`                                                | `@kwivajs/mcp`                                                                                        |
| Modules                                        | (packages)                                              | `@Module` boundaries                                         | `defineModule` (ADR-0108)                                                                             |

### Server-framework coverage

The second batch is all HTTP/server tooling, so it maps onto one thin layer:

| Area                              | Elysia                    | Hono                  | Nitro            | H3                     | Kwiva                                                                              |
| --------------------------------- | ------------------------- | --------------------- | ---------------- | ---------------------- | ---------------------------------------------------------------------------------- |
| Routing, params, groups, mounting | ✅                        | ✅                    | ✅ file-based    | ✅                     | `defineController`/`defineRoute`, modules; file-based API routes are a W6 decision |
| Middleware and lifecycle          | ✅ ordered hooks          | ✅ onion              | ✅ plugins/hooks | ✅ wrapping middleware | `defineMiddleware` + pipeline                                                      |
| Validation at the boundary        | Standard Schema / TypeBox | validator adapters    | Standard Schema  | Standard Schema        | `defineContract` (Standard Schema)                                                 |
| Context and request API           | ✅                        | ✅                    | via H3           | ✅ `H3Event`           | `ctx`                                                                              |
| Responses, streaming, SSE         | ✅                        | ✅                    | via H3           | ✅ `EventStream`       | `ctx` helpers, SSE, streaming                                                      |
| WebSocket                         | ✅                        | ✅                    | ✅ crossws       | ✅ crossws             | `api.ws()` async generators                                                        |
| Cookies and sessions              | ✅                        | ✅                    | via H3           | ✅ Iron sessions       | Better Auth (Iron sessions rejected)                                               |
| Static assets                     | ✅                        | ✅                    | ✅               | ✅                     | assets + `assetUrl`; ETag/Range/precompression is PAR-044                          |
| KV / storage                      | —                         | —                     | ✅ unstorage     | —                      | `storage`, cache/KV; mount namespaces are PAR-046                                  |
| Cache and route rules             | —                         | ✅ cache/etag         | ✅ route rules   | ✅ route rules         | route/response cache exists; rules + conditional requests are PAR-041/042          |
| Security headers, compression     | ✅ plugins                | ✅ built-in           | partial          | partial                | PAR-043                                                                            |
| Proxy                             | —                         | ✅                    | ✅               | ✅                     | PAR-045                                                                            |
| Tasks and scheduling              | cron plugin               | —                     | ✅               | —                      | `defineTask` + scheduler                                                           |
| Deployment presets                | adapters                  | adapters              | ✅ ~40 presets   | adapters               | Bun-first + cloud plan                                                             |
| OpenAPI                           | ✅                        | ✅                    | ✅ experimental  | —                      | contracts → OpenAPI + Scalar                                                       |
| Typed client                      | Eden                      | `hc`                  | —                | —                      | `client` singleton + data hooks                                                    |
| JSX / UI                          | html plugin               | ✅ JSX/streaming      | renderer         | html helper            | `definePage`, layouts, islands                                                     |
| Testing                           | `handle()`                | `testClient`          | Vitest env       | `app.request`          | `@kwivajs/testing`                                                                 |
| CLI / agent DX                    | CLI                       | ✅ agent-oriented CLI | CLI              | CLI                    | `kwiva` CLI; agent commands are PAR-050                                            |
| Plugins / runtime hooks           | ✅                        | middleware            | ✅               | ✅                     | Config sections + `defineX` discovery; a runtime plugin system is rejected         |

## 5. Non-goals and deliberate rejections

These are recorded so future agents do not re-open them without a new ADR.

- **Decorator-driven DI, `Reflector`, `SetMetadata`, custom decorators** [NestJS]. Kwiva's discovery and `defineX` factories are the model. Concepts map; the machinery does not.
- **RxJS interceptors** [NestJS]. Middleware plus `onAfterHandle` covers the use cases; async iterators cover streaming.
- **The ORM zoo** (TypeORM, Sequelize, Mongoose, Prisma, MikroORM, Drizzle) [NestJS]. One Kysely-backed data layer is the architectural contract.
- **MongoDB, Memcached, DynamoDB** [Laravel/NestJS]. Postgres + Redis (cache/KV) is the supported shape.
- **Blade, Livewire, Volt** [Laravel]. Pages, islands and the typed client are the UI model.
- **PHP `Str`/`Stringable`** [Laravel]. `lodash-es` + `pluralize` are the answer.
- **Octane's long-lived worker model** [Laravel]. Bun is the runtime; there is no PHP-style process to keep alive.
- **Passport/JWT/class-validator/reflect-metadata as separate stacks** [NestJS]. Better Auth and Standard Schema already occupy those slots.
- **Express/Fastify platform adapters** [NestJS]. Elysia is the sealed HTTP engine (ADR-0011).
- **Next.js co-hosting, Supabase, Azure Functions adapters** [NestJS]. Outside Kwiva's UI and Postgres-first deployment model.
- **GraphQL as a core surface** [NestJS]. Only the optional W6-01 adapter may be considered; the default stays contract-first RPC + OpenAPI + MCP.
- **Full CQRS/event sourcing** [NestJS]. Services, events and workflows cover the normal cases; W6-02 is a decision gate, not a commitment.
- **A microservice transport for every broker at once** [NestJS]. Drivers land on demand in W3.
- **Runtime adapter zoos beyond Bun and the cloud targets** [Elysia/Hono/H3] (Node, Deno, Cloudflare, Lambda, Vercel, Netlify, service workers, …). Only the cloud plan's Vercel/Cloudflare targets apply.
- **Router zoos and presets** [Hono] (`SmartRouter`, `RegExpRouter`, `hono/tiny`, …). The router lives inside the sealed engine.
- **Auto-imports and runtime plugin-directory systems** [Nitro]. Kwiva uses explicit imports, config sections and `defineX` discovery.
- **Iron-sealed sessions** [H3]. Better Auth owns sessions.
- **Vite/Rollup/Rspack builder switches** [Nitro]. Kwiva is Bun.build-based.
- **Validator adapter zoos** [Hono]. Standard Schema is the single contract.
- **Meta-framework layering** [Hono/Nitro] (HonoX, Nuxt, SolidStart, Analog). Kwiva is the framework.
- **Porting PHP ecosystem tooling** (Pint, PHPStan, Psalm, Pest, Sail, Homestead, Valet, Composer, Packagist). TypeScript equivalents already exist.
- **A new engine without an ADR**, a new package that closes a cycle, or a new field kind that is not additive to the model IR.

## 6. Adaptation register

60 items: 40 application-framework items in the main table and 20 server-framework additions in §6.1. `Shape` uses §3. `Wave` is the target sequencing, not a promise. `[Panel]` marks coordination with M12.

| ID      | Capability                                                     | Source                                    | Shape      | Owner                                          | Wave |
| ------- | -------------------------------------------------------------- | ----------------------------------------- | ---------- | ---------------------------------------------- | ---- |
| PAR-001 | Outbound HTTP client with retry, timeout, fakes                | L `Http`, N `@nestjs/http-client`/axios   | H          | `@kwivajs/http`                                | W1   |
| PAR-002 | Security headers, CSP, compression, trusted proxies/hosts      | L/N Helmet equivalents                    | H          | `@kwivajs/http`                                | W1   |
| PAR-003 | Health checks and liveness/readiness route                     | N Terminus, L health route                | C          | `@kwivajs/http`                                | W1   |
| PAR-004 | Internationalization and translation                           | L localization, N `@nestjs/i18n`          | S          | `@kwivajs/i18n` (new)                          | W1   |
| PAR-005 | Multi-channel notifications                                    | L notifications                           | C          | `@kwivajs/notifications` (new)                 | W1   |
| PAR-006 | pgvector: vector fields, HNSW index, nearest + hybrid search   | L 13 vector support                       | C/data DSL | `@kwivajs/data`                                | W2   |
| PAR-007 | REST query contract: filters, sorts, includes, fields          | L Spatie Query Builder, N nestjs-paginate | S          | `@kwivajs/data`                                | W2   |
| PAR-008 | Feature flags with cache/DB stores                             | L Pennant                                 | C          | `@kwivajs/features` (new)                      | W2   |
| PAR-009 | Typed, cached, DB-backed settings                              | L Spatie Settings                         | C          | `@kwivajs/settings` (new)                      | W2   |
| PAR-010 | Audit/activity trail with retention                            | L Spatie ActivityLog/Auditing             | S          | `@kwivajs/audit` (new)                         | W2   |
| PAR-011 | Image processing and storage conversions                       | L Image facade                            | S          | `@kwivajs/image` (new)                         | W2   |
| PAR-012 | Distributed lock primitive (lease, extend, release)            | L cache locks, N `@nestjs/locks`          | H          | `@kwivajs/core`                                | W2   |
| PAR-013 | Deadlock retry and savepoint polish                            | L DB transactions                         | H          | `@kwivajs/data`                                | W2   |
| PAR-014 | Search driver seam + Meilisearch/Typesense adapters            | L Scout, N Elasticsearch module           | A          | `@kwivajs/data` + `@kwivajs/search-*`          | W3   |
| PAR-015 | Extra mail transports: Postmark, Mailgun, SES, SendGrid        | L/N mail drivers                          | A          | `@kwivajs/mail-*`                              | W3   |
| PAR-016 | External broadcast drivers: Pusher, Ably                       | L broadcasting                            | A          | `@kwivajs/broadcast-*`                         | W3   |
| PAR-017 | BullMQ queue adapter                                           | N `@nestjs/bullmq`                        | A          | `@kwivajs/jobs-bullmq`                         | W3   |
| PAR-018 | Broker transports: Kafka, NATS, RabbitMQ, Redis, MQTT          | N microservices                           | A          | `@kwivajs/events-*` / `@kwivajs/jobs-*`        | W3   |
| PAR-019 | Billing: plans, subscriptions, invoices, webhooks, portal      | L Cashier/Spark                           | C + A      | `@kwivajs/billing` + `@kwivajs/billing-stripe` | W4   |
| PAR-020 | Observability: OTel traces/metrics, error hook                 | N `@nestjs/observe`, L Nightwatch/Pulse   | S          | `@kwivajs/observe` (new)                       | W4   |
| PAR-021 | Idempotency keys for routes and jobs                           | N `@nestjs/idempotency`                   | H          | `@kwivajs/http` + `@kwivajs/jobs`              | W4   |
| PAR-022 | Outbound webhooks + inbound verification + raw body            | N `@nestjs/webhooks`, L webhook channel   | H          | `@kwivajs/http`                                | W4   |
| PAR-023 | Signed routes and URLs                                         | L signed URLs/middleware                  | H          | `@kwivajs/http`                                | W4   |
| PAR-024 | Maintenance mode (`down`/`up`)                                 | L maintenance mode                        | H          | `@kwivajs/http` + `@kwivajs/cli`               | W4   |
| PAR-025 | API versioning helper                                          | N versioning                              | H          | `@kwivajs/http`                                | W4   |
| PAR-026 | Schema derivation helpers (`partial`, `pick`, `omit`, `merge`) | N `@nestjs/mapped-types`                  | H          | `@kwivajs/http`                                | W4   |
| PAR-027 | Circuit breaker and bulkhead helpers                           | N `@nestjs/resilience`                    | H          | `@kwivajs/core`                                | W4   |
| PAR-028 | REPL/tinker with booted app context                            | L Tinker, N REPL                          | H          | `@kwivajs/cli`                                 | W5   |
| PAR-029 | Browser E2E testing adapter                                    | L Dusk, N testing recipes                 | A          | `@kwivajs/testing`                             | W5   |
| PAR-030 | Precognition-style client validation                           | L Precognition                            | H          | `@kwivajs/client` + `@kwivajs/http`            | W5   |
| PAR-031 | PDF and spreadsheet generation                                 | L Dompdf/Excel ecosystem                  | S          | `@kwivajs/pdf` + Panel                         | W5   |
| PAR-032 | JSON:API resource serializer                                   | L 13 JSON:API resources                   | H          | `@kwivajs/http`                                | W5   |
| PAR-033 | Media library conventions and conversions                      | L Spatie Media Library                    | H          | `@kwivajs/storage` + `@kwivajs/data`           | W5   |
| PAR-034 | Sluggable and taggable model helpers                           | L Spatie Sluggable/Tags                   | H          | `@kwivajs/data`                                | W5   |
| PAR-035 | Backup and restore command                                     | L Spatie Backup                           | H          | `@kwivajs/cli`                                 | W5   |
| PAR-036 | Process, benchmark, lottery and sleep helpers                  | L support helpers                         | H          | `@kwivajs/core`                                | W5   |
| PAR-037 | GraphQL adapter                                                | N GraphQL                                 | A (gated)  | `@kwivajs/graphql`                             | W6   |
| PAR-038 | CQRS/event sourcing decision                                   | N `@nestjs/cqrs`                          | C (gated)  | `@kwivajs/core` + `@kwivajs/events`            | W6   |
| PAR-039 | Lazy module loading                                            | N `LazyModuleLoader`                      | H (gated)  | `@kwivajs/core`                                | W6   |
| PAR-040 | gRPC transport                                                 | N gRPC                                    | A (gated)  | `@kwivajs/events-grpc`                         | W6   |

Register totals: 7 constructs (PAR-003, 005, 006, 008, 009, 019, 038), 9 sections/facades (PAR-004, 007, 010, 011, 020, 041, 046, 056, 059), 9 adapter families (PAR-014–018, 019, 029, 037, 040), 6 ADR-gated decisions (PAR-037–040, 055, 056), and the rest helpers/middleware. Counts overlap where a family has both a section and an adapter.

### 6.1 Server-framework additions (Elysia, Hono, Nitro, H3)

The second research batch adds no new constructs and no new engines beyond optional adapters; it mostly reuses the HTTP code paths from W1/W4. `Shape` uses §3.

| ID      | Capability                                                                                                | Source                   | Shape     | Owner                                | Wave |
| ------- | --------------------------------------------------------------------------------------------------------- | ------------------------ | --------- | ------------------------------------ | ---- |
| PAR-041 | Route rules config (`headers`, `redirect`, `proxy`, `cors`, `cache`, `swr`, `prerender`)                  | Nitro, H3                | S         | `@kwivajs/http`                      | W7   |
| PAR-042 | HTTP cache semantics + `cached()` handler/function helpers                                                | Nitro, Hono, H3          | H         | `@kwivajs/http`                      | W7   |
| PAR-043 | Security/response middleware: CSP nonce, compression, request-id, timeout, trailing-slash, IP restriction | Elysia, Hono             | H         | `@kwivajs/http`                      | W7   |
| PAR-044 | Static asset serving polish: ETag/304, Range, precompressed, path safety                                  | Nitro, H3, Hono          | H         | `@kwivajs/http` + `@kwivajs/cli`     | W7   |
| PAR-045 | Proxy helpers (`proxy`, `proxyRequest`, forwarded headers, internal dispatch)                             | Nitro, H3, Hono          | H         | `@kwivajs/http`                      | W7   |
| PAR-046 | KV mountable namespaces + dev/prerender overrides + driver expansion                                      | Nitro                    | S         | `@kwivajs/core`                      | W7   |
| PAR-047 | Prerender/static generation for pages and GET routes                                                      | Nitro, Hono              | H         | `@kwivajs/cli`                       | W7   |
| PAR-048 | Server-side in-process fetch (`serverFetch`)                                                              | Nitro                    | H         | `@kwivajs/http`                      | W7   |
| PAR-049 | Storage-aware file-upload validation helpers                                                              | Elysia, Hono             | H         | `@kwivajs/http` + `@kwivajs/storage` | W7   |
| PAR-050 | Agent-first CLI: `routes --json`, `request`, `snapshot`, `diff`, `benchmark`                              | Hono                     | H         | `@kwivajs/cli`                       | W7   |
| PAR-051 | Basic/bearer auth middleware                                                                              | H3, Hono                 | H         | `@kwivajs/http`                      | W7   |
| PAR-052 | Early Hints + Server-Timing helpers                                                                       | H3, Nitro, Hono, Elysia  | H         | `@kwivajs/http`                      | W7   |
| PAR-053 | JSX streaming with `Suspense`/`ErrorBoundary`                                                             | Hono                     | H         | `@kwivajs/ui`                        | W7   |
| PAR-054 | Generic JSON-RPC handler                                                                                  | H3                       | H         | `@kwivajs/http`                      | W7   |
| PAR-055 | File-based API route convention                                                                           | Nitro, Elysia autoroutes | H (gated) | `@kwivajs/http`                      | W6   |
| PAR-056 | Compatibility date for deploy presets                                                                     | Nitro                    | S (gated) | `@kwivajs/deploy`                    | W6   |
| PAR-057 | Dev proxy for the dev server                                                                              | Nitro                    | H         | `@kwivajs/cli`                       | W7   |
| PAR-058 | Low-value HTTP primitives: chunked cookies, request fingerprint, QUERY method, `Accept-Query`             | H3                       | H         | `@kwivajs/http`                      | W7   |
| PAR-059 | Bundled server-assets disk (`assets:server`)                                                              | Nitro                    | S         | `@kwivajs/storage`                   | W7   |
| PAR-060 | Language-detection middleware                                                                             | Hono                     | H         | `@kwivajs/i18n`                      | W1   |

## 7. Waves and sequencing

```
W0 prerequisites
 └─ W1 app readiness (PAR-001..005, 060)
     ├─ W2 data & product depth (PAR-006..013)
     ├─ W4 platform polish (PAR-019..027)        [needs W1-01/W1-02]
     ├─ W7 server-framework parity (PAR-041..054, 057..059) [shares HTTP paths with W1/W4]
     └─ W5 DX & documents (PAR-028..036)          [needs W2-06, W4-04]
         └─ W3 driver ecosystem (PAR-014..018)    [demand-driven]
             └─ W6 exploratory decisions (PAR-037..040, 055..056) [ADR-gated]
```

- **W1** is the only wave that can start without a product decision: every app needs an HTTP client, security headers, a health route, translations and notifications.
- **W2** deepens data and product features; most items also feed M12 Panel.
- **W3** adds adapters only when a user or deployment needs them; each needs an ADR for its engine.
- **W4** is platform polish; it coordinates with Panel ops and cloud deployments.
- **W5** is DX and document production; the PDF/spreadsheet and media items pair with Panel.
- **W6** contains decisions, not commitments. Each gate ends in an ADR that either adopts or rejects.
- **W7** is the server-framework batch (Elysia, Hono, Nitro, H3). Its items reuse W1/W4 code paths and can be scheduled with them; it is separate only for traceability.

Wave exit gate (every wave): `bun run typecheck && bun test && bun test test/functionality/ --path-ignore-patterns="archive" && bun run lint && bun run build`.

## 8. Task templates

Each task in §9 says "Template C/S/A/H" and then lists only item-specific work. The template's own checklist is:

**Template C — new construct**

- [ ] ADR written (if the item introduces an engine or a durable decision); number exists in the ADR-0025 registry.
- [ ] `defineX` factory + exported option/result types in the owner package.
- [ ] Default folder added to `DEFAULT_FOLDERS` (`@kwivajs/core`), `project-structure.md`, and discovery tests.
- [ ] `kwiva make:x` generator in the CLI registry (`MAKE_TARGETS`), with the const-suffix rule.
- [ ] Unit + integration tests; a functionality gate if the surface is public.
- [ ] `07-feature-catalog.md` entry (signature, folder, owning doc), `06-package-map.md` entry, owning doc section.
- [ ] Barrel surface snapshot updated (additive only).
- [ ] Changeset for every touched package.
- [ ] Size budget respected (file ≤400, non-test function ≤80); folder convention (`index.ts`).

**Template S — config section/facade**

- [ ] Section type + validator in the owner package; env refs only via `checkEnvRefs`.
- [ ] Example `src/config/<name>.ts`; initializer wired in `applyConfigSections` / boot seam.
- [ ] Facade or explicit helper exports; reset hooks for tests.
- [ ] Memory driver/default for tests plus at least one real driver test.
- [ ] Docs (`10-database.md`, `11-server.md`, or a new numbered doc), package map, changeset.

**Template A — provider adapter**

- [ ] New package `@kwivajs/<concern>-<provider>` depending inward only.
- [ ] Engine imported only inside the adapter; `engine-imports.test.ts` seal entry added.
- [ ] Installer/registration function (no app-facing `defineX`) and config selection from the concern's section.
- [ ] Integration test with a fake/recorded engine; real engine test documented as opt-in.
- [ ] Graph-gate expected edge, package map, docs, changeset.

**Template H — helper/middleware**

- [ ] Export from the owner package's public barrel.
- [ ] Tests (unit; request-level for middleware).
- [ ] Doc section and changeset.

## 9. Task breakdown

Checkboxes are the execution record. Task IDs are stable; do not renumber.

### W0 — Prerequisites

- [ ] **W0-01 · Register this plan.** Add a pointer from `docs/r1-r2-r3.md`'s reading order (or the next execution plan) to this file; no AGENTS.md change is required.
- [ ] **W0-02 · ADR slots.** Reserve registry numbers for the first W1/W2/W7 decisions (notifications, i18n, health, pgvector, image engine, route rules, KV mounts) in `ADR-0025`; create the ADR files only when each task starts.
- [ ] **W0-03 · Package scaffold check.** Confirm `packages/_template` or the closest existing package is the scaffold source; document the exact file set a new package needs (package.json, tsconfig, src/index.ts, README, test folder).
- [ ] **W0-04 · Dependency graph budget.** Write the target edge list for all new packages in this plan into §7 of the package map _before_ creating packages, so `graph.test.ts` expectations can be updated deliberately.
- [ ] **W0-05 · Reconcile the Elysia engine record.** ADR-0011 and AGENTS.md name Elysia as the sealed HTTP engine, but `packages/http/package.json` has no Elysia dependency and `src/engine/` is a Bun.serve-native kernel. Decide whether this is a documented supersession (write/amend the ADR) or a regression (restore the seal) before W7 touches the HTTP layer.

### W1 — App readiness (P0)

- [x] **W1-01 · Outbound HTTP client** `[PAR-001]` · Template H · `@kwivajs/http`
  - [ ] `http(url)` pending request: `get/post/put/patch/delete/head`, `withHeaders`, `withToken`, `timeout`, `retry(times, { backoff })`, `throw`, `json<T>()`, `text()`.
  - [ ] `http.fake(handler | responses)` and `assertSent`, `assertSentCount`, `assertNothingSent`; restore hook.
  - [ ] Native `fetch` only; no engine, no seal entry.
  - [ ] Tests: success, JSON parse, non-2xx `throw` vs passthrough, retry on 5xx/network error, timeout, fake assertions.
  - [ ] Docs: `11-server.md#outbound-http-client`.

- [x] **W1-02 · Security middleware** `[PAR-002]` · Template H · `@kwivajs/http`
  - [ ] `secureHeaders()` (HSTS, `X-Content-Type-Options`, frame policy, referrer policy, permissions policy).
  - [ ] `csp({ directives, nonce })` compatible with page rendering; document the nonce seam.
  - [ ] `compress()` with content-type and threshold options.
  - [ ] `trustedProxies(list)` and `trustedHosts(list)` applied in the server config path (not just middleware).
  - [ ] Tests through `server.handle(new Request(...))`: headers present, CSP nonce matches page markup, gzip negotiation, rejected host.
  - [ ] Docs: `11-server.md#built-in-middleware`.

- [x] **W1-03 · Health checks** `[PAR-003]` · Template C · `@kwivajs/http`
  - [ ] `defineHealthCheck({ name, check })` (suffix `Check`), discovered from `src/app/health/`.
  - [ ] Config section `health`: route (default `/health`), liveness/readiness paths, timeout per check.
  - [ ] Built-in checks: database ping, cache get/set, storage head (optional disk), queue worker metrics (optional).
  - [ ] `/health/live` never touches dependencies; `/health/ready` runs checks with short timeouts and returns 200/503 JSON.
  - [ ] Aligns with `docs/integrations/vercel.md` V9 (`/health/live`, `/health/ready`); update that doc's task row if the paths differ.
  - [ ] Tests: all-up, one-down, timeout, no-check route.
  - [ ] `kwiva doctor` reports health config drift.

- [x] **W1-04 · Internationalization** `[PAR-004]` · Template S · `@kwivajs/i18n` (new)
  - [ ] Config section `locale`: `default`, `supported`, `fallback`, resolver order (header/cookie/session/query), and catalog path.
  - [ ] Catalogs under `src/lang/<locale>/<namespace>.ts`; nested keys; placeholders; pluralization (`one/other`, CLDR-ish rules); missing-key fallback with dev warning.
  - [ ] `__()`, `trans()`, `locale()` helpers; ambient locale in ALS so pages, contracts and jobs resolve consistently.
  - [ ] `kwiva make:lang <locale>` generator and a `lang:list` command.
  - [ ] Optional client hook `useLocale()` for pages; server-injected locale.
  - [ ] `Accept-Language` detection middleware (PAR-060) sharing the resolver order with the config section.
  - [ ] Tests: fallback chain, interpolation, plurals, missing key, request resolution, job inheritance.
  - [ ] Docs: new `14-i18n.md` or a section in `12-ui.md`; catalog and package map.

- [x] **W1-05 · Notifications** `[PAR-005]` · Template C · `@kwivajs/notifications` (new)
  - [ ] ADR decides: separate package vs extending `@kwivajs/mail`, channel model, database table, queue integration, and the relationship to Panel's internal notification service.
  - [ ] `defineNotification({ channels, toMail?, toDatabase?, toBroadcast?, toWebhook?, toSlack?, toSms? })` (suffix `Notification`); `notify(notifiable, Notification)` and `Notification.send`.
  - [ ] Channel seam `NotificationChannel`; built-ins: mail (reuses `defineMail`), database (model-backed, tenant-scoped), broadcast (events + channels), webhook (signed, retried via jobs). Slack and SMS are adapters.
  - [ ] Database channel ships a migration helper/table and a prune task; read/unread API.
  - [ ] Discovery folder `src/app/notifications/`; `kwiva make:notification <Name>`.
  - [ ] Fakes: `fakeNotifications`, `assertSent`, `assertSentOn`, `assertNothingSent`.
  - [ ] API naming check: framework `defineNotification` must not collide with Panel's `definePanelNotification`; document the split.
  - [ ] Tests: each channel, queue/afterCommit, tenant isolation, fake assertions, failure handling.
  - [ ] Panel coordination: Panel either dispatches through this package or is documented as UI-only.

- [x] **W1-06 · Wave 1 integration proof.** Use `examples/todo-app-m4-m7` (or a new example) with the HTTP client, a health route, translated pages and one mail+database notification. Update the example's docs; run the full gate.

### W2 — Data and product depth (P1)

> **Status 2026-12-16**: W2-01, W2-02, W2-05, W2-06, W2-07 and W2-08 are
> implemented and pass the full `bun run ci` gate. W2-03 and W2-04 are
> deferred by product decision.

- [x] **W2-01 · pgvector and hybrid search** `[PAR-006]` · Template C + data DSL · `@kwivajs/data`
  - [ ] ADR: extension availability (PGLite/Bun.SQL/Neon), dimension limits, index type/metric, and the additive model-IR change.
  - [ ] Migration DSL: `db.extension("vector")` guard, `t.vector("embedding", { dimensions })`, `db.vectorIndex(table, column, { type: "hnsw", metric: "cosine" })`.
  - [ ] Model field `f.vector({ dimensions })` → additive `FieldKind`; `MODEL_IR_VERSION` stays 1 per the additive rule; update the IR docs and tests.
  - [ ] Builder: `.nearest(field, embedding, { limit, metric })`, distance select, and `.search(term).nearest(...)` hybrid ranking.
  - [ ] Tenant and soft-delete scopes apply; `kwiva doctor` reports a missing extension.
  - [ ] Tests: SQL compile snapshots always; PGLite integration when the extension is available, otherwise a documented skip.
  - [ ] Docs: `10-database.md#vector-search`; catalog search section.

- [x] **W2-02 · REST query contract** `[PAR-007]` · Template S · `@kwivajs/data`
  - [ ] Model/config options: `allowedFilters`, `allowedSorts`, `allowedIncludes`, `allowedFields`, `maxPerPage`.
  - [ ] Parse `filter[field]=value`, `sort=-created_at`, `include=author`, `fields[posts]=id,title`; unknown or disallowed → 422 with field errors.
  - [ ] Compose with auto-exposed REST endpoints, pagination, FTS and `whereCan`; never allow arbitrary SQL columns.
  - [ ] Tests: allowed/denied combinations, injection attempts, include relation, max page size.
  - [ ] Docs: `10-database.md` + `11-server.md#api-design`.

- [ ] **W2-03 · Feature flags** (deferred) `[PAR-008]` · Template C · `@kwivajs/features` (new)
  - [ ] `defineFeature({ name, default, resolve })` (suffix `Feature`) + `feature(Flag)` / `features()` facade.
  - [ ] Stores: memory (tests), cache/KV, database (model); per-user/tenant scope.
  - [ ] `kwiva make:feature <Name>`; discovery folder `src/app/features/`.
  - [ ] Optional page/client exposure: server injects resolved flags; `useFeature()` hook.
  - [ ] Tests: default, override, scoped resolution, store fallback.
  - [ ] Docs: catalog + package map + a section in `11-server.md` or a new doc.

- [ ] **W2-04 · Settings** (deferred) `[PAR-009]` · Template C · `@kwivajs/settings` (new)
  - [ ] `defineSettings({ group, schema, encrypted? })` (suffix `Settings`) with typed get/set/all.
  - [ ] DB table + cache (remember/invalidate on write); encryption delegated to a public crypto helper if one exists, otherwise documented as plain.
  - [ ] `kwiva make:settings <Name>`; discovery folder `src/app/settings/`.
  - [ ] Tests: defaults, persistence, cache invalidation, schema rejection, tenant scope.
  - [ ] Docs: catalog + package map.

- [x] **W2-05 · Audit trail** `[PAR-010]` · Template S · `@kwivajs/audit` (new)
  - [ ] ADR: framework package vs Panel sink; actor/tenant/request-id capture; redaction; hash chaining; retention.
  - [ ] Config section `audit`: enabled, store, retention days, redact keys, include IP/user-agent.
  - [ ] `audit({ action, subject, changes, actor? })` helper and a model `.audited()` option (or observer preset) that records create/update/delete with diffs.
  - [ ] Query API + prune task; export hook for Panel.
  - [ ] Tests: diff correctness, redaction, tenant isolation, retention prune.
  - [ ] Panel coordination: Panel audit UI consumes the same sink; no second table.

- [x] **W2-06 · Image processing** `[PAR-011]` · Template S · `@kwivajs/image` (new)
  - [ ] ADR for the engine (Bun-native image support if viable; otherwise a sealed library) and its seal entry.
  - [ ] `image(source).resize/crop/cover/contain/format/quality/toBuffer/store(disk, key)`; metadata read.
  - [ ] Model conversion helper or config map (`conversions: { thumb: { width: 128 } }`) integrated with `@kwivajs/storage`; no IR change if kept in options.
  - [ ] Tests with a fixture image (dimensions, format, storage round-trip); a fake engine for unit tests.
  - [ ] Panel coordination: upload thumbnails use the same conversions.

- [x] **W2-07 · Distributed locks** `[PAR-012]` · Template H · `@kwivajs/core`
  - [ ] `cache.lock(key, { ttl, owner? })` → `{ acquire(waitMs?), release, extend(ttl) }` over the existing cache/KV drivers.
  - [ ] Fencing token returned by `acquire`; document the guarantee.
  - [ ] Reuse in scheduler (`onOneServer`-style) and jobs `withoutOverlap` where the driver supports it.
  - [ ] Tests: contention, expiry, extend, release by non-owner, tenant prefix.
  - [ ] Docs: `10-database.md#cache-and-kv`.

- [x] **W2-08 · Transaction polish** `[PAR-013]` · Template H · `@kwivajs/data`
  - [ ] Confirm nested `context.db.transaction` uses savepoints; add a `retries` option for deadlock/serialization codes.
  - [ ] Tests: nested rollback, deadlock retry with a simulated error, after-commit ordering.
  - [ ] Docs: `10-database.md#transactions`.

### W3 — Driver ecosystem (P2, demand-driven)

- [ ] **W3-01 · Search driver seam** `[PAR-014]` · Template A · `@kwivajs/data` + `@kwivajs/search-*`
  - [ ] Widen `SearchConfig` from `{ engine: "postgres" }` to a driver union; keep Postgres the default and fully supported.
  - [ ] `SearchDriver` interface: index/update/remove/flush/search, settings, health. Registry in data.
  - [ ] `@kwivajs/search-meilisearch` and `@kwivajs/search-typesense` adapters (each seals its engine; ADR each).
  - [ ] Model `search` block stays unchanged; index sync via observers/jobs; `kwiva search:reindex` routes to the active driver.
  - [ ] Tests: fake driver contract suite; adapter tests against a fake HTTP engine; real engine opt-in.
  - [ ] Docs: search section in `10-database.md` + package map.

- [ ] **W3-02 · Mail transports** `[PAR-015]` · Template A · `@kwivajs/mail-*`
  - [ ] One package per provider: Postmark, Mailgun, SES, SendGrid (follow `@kwivajs/mail-resend` exactly).
  - [ ] Each seals its SDK/HTTP engine, exports an installer + option types, and is selected by `mail.transport`.
  - [ ] Tests: request shaping against a recorded fake; attachment and error mapping.
  - [ ] Docs: config-selected adapter table + package map; changeset per package.

- [ ] **W3-03 · External broadcast drivers** `[PAR-016]` · Template A · `@kwivajs/broadcast-*`
  - [ ] ADR: broadcast driver seam in `@kwivajs/http` (local hub default), client subscription strategy, and whether client hooks can talk to external providers directly.
  - [ ] `BroadcastDriver` interface; `local`, `pusher`, `ably` implementations.
  - [ ] Server auth for private/presence channels; client subscription adapter.
  - [ ] Tests: channel auth, payload shape, presence join/leave with a fake provider.
  - [ ] Docs: `11-server.md#websocket-routes` + package map.

- [ ] **W3-04 · BullMQ queue adapter** `[PAR-017]` · Template A · `@kwivajs/jobs-bullmq`
  - [ ] Follow `@kwivajs/jobs-pg-boss`: installer, engine options, `jobs.driver: "bullmq"`, env refs for Redis.
  - [ ] Map Kwiva job semantics (tries, backoff, priority, unique, delayed, batches/chains) onto BullMQ; document gaps.
  - [ ] Tests: fake queue engine contract; Redis integration opt-in.
  - [ ] Docs: `06-package-map.md#config-selected-provider-adapter-packages` + jobs config docs.

- [ ] **W3-05 · Broker transports** `[PAR-018]` · Template A · `@kwivajs/events-*` / `@kwivajs/jobs-*`
  - [ ] ADR: naming and split (one `@kwivajs/bus-<broker>` exposing both an events driver and a jobs driver, vs separate `events-*`/`jobs-*` packages). Recommendation: split by concern, shared internal transport base.
  - [ ] Start with Kafka and NATS (most requested), then RabbitMQ, Redis pub/sub and MQTT on demand.
  - [ ] Each adapter: connection config with env refs, consumer group/queue semantics, serialization, error/retry mapping, graceful shutdown, health.
  - [ ] Request/response pattern helper (Nest `ClientProxy.send` analogue) if it can be expressed without a new construct.
  - [ ] Tests: in-memory broker fake for contract tests; docker-based integration documented as opt-in.
  - [ ] Docs: events/jobs config docs + package map; one ADR per engine.

### W4 — Platform polish (P1/P2)

> **Status 2026-12-16**: W4-03..W4-09 are implemented. W4-01 (billing) and
> W4-02 (observability) are deferred by product decision, and the W1 i18n tail
> is deferred too.

- [ ] **W4-01 · Billing** (deferred) `[PAR-019]` · Template C + A · `@kwivajs/billing` + `@kwivajs/billing-stripe`
  - [ ] ADR: scope (subscriptions, one-time, meters, invoices, portal, trials), what Better Auth's billing plugin owns vs this package, and the first provider (Stripe recommended).
  - [ ] Core facade `billing` + `definePlan` (suffix `Plan`) if plans are declarative; customer/subscription lookup, checkout/portal, webhook handler, entitlement checks.
  - [ ] Stripe adapter seals the SDK, maps webhooks idempotently (raw body from W4-04), and stores provider ids in a model.
  - [ ] Tests: webhook fixture replay, idempotency, plan resolution, failure paths; no live Stripe.
  - [ ] Docs: new `15-billing.md`; catalog/package map; Panel coordination note (billing screens are not M12).

- [ ] **W4-02 · Observability** (deferred) `[PAR-020]` · Template S · `@kwivajs/observe` (new)
  - [ ] ADR for the OTel engine and its seal; config section `observe`: service name/version, exporter (console/OTLP/none), sampling, redaction.
  - [ ] Auto-instrument HTTP routes (route id), DB queries, jobs, events, workflows, outbound HTTP (W1-01), MCP tool calls.
  - [ ] Metrics: request duration/count/errors, queue depth (reuse `queueMetrics`), workflow runs; custom `meter()` helper.
  - [ ] Error hook for provider adapters (e.g., Sentry) without adding the provider to core.
  - [ ] Tests: in-memory exporter span assertions, redaction, disabled mode.
  - [ ] Panel coordination: ops dashboard consumes exported metrics; do not duplicate.

- [x] **W4-03 · Idempotency** `[PAR-021]` · Template H · `@kwivajs/http` + `@kwivajs/jobs`
  - [ ] `idempotency()` middleware: `Idempotency-Key` header, cache/KV store, request fingerprint, replay stored response, concurrent-request lock.
  - [ ] `defineJob` option `idempotencyKey` (or `unique` reuse) for job-level dedupe.
  - [ ] Tests: same key replay, different body conflict, concurrent requests, TTL expiry.
  - [ ] Docs: `11-server.md#middleware-and-auth` + jobs docs.

- [x] **W4-04 · Webhooks and raw body** `[PAR-022]` · Template H · `@kwivajs/http`
  - [ ] Raw-body capture option on the server for configured routes.
  - [ ] Inbound `verifyWebhook({ secret, tolerance })` with HMAC + timestamp + constant-time compare; replay rejection.
  - [ ] Outbound `sendWebhook(url, payload, { secret, retries, afterCommit })` using W1-01 and jobs; signed headers.
  - [ ] Tests: valid/invalid/tampered/expired signatures, retry, after-commit.
  - [ ] Docs: `11-server.md#webhooks`.

- [x] **W4-05 · Signed routes** `[PAR-023]` · Template H · `@kwivajs/http`
  - [ ] `signedRoute(nameOrPath, params, { expiresAt })`, `temporarySignedRoute`, `hasValidSignature(request)`.
  - [ ] `signedMiddleware()` returns 403 on tamper/expiry; key from app config (`key:generate` already exists).
  - [ ] Tests: valid, tamper, expiry, query-order independence.
  - [ ] Docs: `11-server.md#signed-urls`.

- [x] **W4-06 · Maintenance mode** `[PAR-024]` · Template H · `@kwivajs/http` + `@kwivajs/cli`
  - [ ] `kwiva down [--secret] [--retry=60] [--render]` and `kwiva up`; state in a file or cache so multiple workers share it.
  - [ ] Middleware returns 503 with `Retry-After`, renders a page or JSON by content negotiation, bypasses with the secret, always allows health routes.
  - [ ] Tests: down/up, bypass, retry header, health exemption.
  - [ ] Docs: `cli-reference.md` + `11-server.md`.

- [x] **W4-07 · API versioning** `[PAR-025]` · Template H · `@kwivajs/http`
  - [ ] Route group option `version: "1"` (URI prefix by default; header/media-type mode optional).
  - [ ] Client route-tree support so `client.PostsController.get` targets the right version.
  - [ ] Tests: two versions of one controller, deprecation header, client resolution.
  - [ ] Docs: `11-server.md#routing`.

- [x] **W4-08 · Schema derivation helpers** `[PAR-026]` · Template H · `@kwivajs/http`
  - [ ] `partialOf`, `pickOf`, `omitOf`, `mergeOf` for Valibot object schemas; preserve JSON Schema output for OpenAPI.
  - [ ] Tests: type + runtime + generated OpenAPI snapshot.
  - [ ] Docs: `11-server.md#api-design`.

- [x] **W4-09 · Resilience helpers** `[PAR-027]` · Template H · `@kwivajs/core`
  - [ ] `circuitBreaker(fn, { threshold, resetMs, fallback })`, `bulkhead(fn, { limit })`, `timeout(fn, ms)`; compose with `retry`/`rescue`.
  - [ ] Tests with a fake clock and failure sequences: open/half-open/closed, bulkhead queue, timeout.
  - [ ] Docs: helpers section.

### W5 — DX, testing and documents (P2/P3)

- [ ] **W5-01 · REPL/tinker** `[PAR-028]` · Template H · `@kwivajs/cli`
  - [ ] `kwiva tinker` boots the kernel and starts a Bun REPL with `app`, `services`, models and `db` in scope; `--execute "code"` for non-interactive; history file.
  - [ ] Tests: `--execute` output, boot failure message; interactive smoke documented.
  - [ ] Docs: `cli-reference.md`.

- [ ] **W5-02 · Browser E2E adapter** `[PAR-029]` · Template A · `@kwivajs/testing`
  - [ ] ADR for the E2E engine (Playwright recommended) and its seal inside `@kwivajs/testing` (optional peer).
  - [ ] `@kwivajs/testing/e2e` subpath: start the app on a random port, provide `browser`, `page`, `visit`, `expect`, and teardown; reuse `bootAppFromRoot`.
  - [ ] Tests: one todo-app flow (create/list/complete) headless; CI notes.
  - [ ] Docs: testing doc + `06-package-map.md`.

- [ ] **W5-03 · Precognition-style validation** `[PAR-030]` · Template H · `@kwivajs/client` + `@kwivajs/http`
  - [ ] Server: a `Precognition: true` header (or dedicated route) runs contract parsing and `authorize`/`prepare` but skips the handler; returns 204 or 422.
  - [ ] Client: `client.validate(routeId, input)` and a `useForm` option to validate on blur.
  - [ ] Tests: valid/invalid/unauthorized, no side effects (handler not called), form integration.
  - [ ] Docs: `09-client.md#forms` + `11-server.md`.

- [ ] **W5-04 · PDF and spreadsheets** `[PAR-031]` · Template S · `@kwivajs/pdf` + Panel
  - [ ] ADR for each engine (HTML→PDF and XLSX/CSV), sealed in `@kwivajs/pdf`.
  - [ ] API: `pdf(html | page).toBuffer()/store()`, `spreadsheet(rows).toXlsx()/toCsv()`.
  - [ ] Panel coordination: `definePanelExport`/`definePanelImport` runners call this package; no duplicate engine in Panel.
  - [ ] Tests: deterministic fixture output (PDF bytes are not compared; text extraction or size/shape assertions), CSV exact, XLSX round-trip.
  - [ ] Docs: package map + Panel export/import docs.

- [ ] **W5-05 · JSON:API serializer** `[PAR-032]` · Template H · `@kwivajs/http`
  - [ ] `jsonApiResource(model, type, { attributes, relationships, links, meta })`, collection wrapper, sparse fieldsets, includes, `application/vnd.api+json`.
  - [ ] Tests: document snapshots for resource/collection/relationship/error.
  - [ ] Docs: `11-server.md#api-design`.

- [ ] **W5-06 · Media library** `[PAR-033]` · Template H · `@kwivajs/storage` + `@kwivajs/data`
  - [ ] `media` table/migration helper (morphTo owner, collection, disk, metadata), `attach`, `url`, `conversions`, `delete`.
  - [ ] Uses W2-06 image conversions; tenant-scoped paths.
  - [ ] Tests: attach/read/delete, multiple collections, conversions.
  - [ ] Panel coordination: media UI is Panel-owned.

- [ ] **W5-07 · Sluggable and taggable** `[PAR-034]` · Template H · `@kwivajs/data`
  - [ ] Model option or observer preset: `slugs: { source: "title", unique: true }`; `tags` relation helper + `syncTags`.
  - [ ] Tests: slug uniqueness/regeneration, tag sync/detach.
  - [ ] Docs: `10-database.md#models`.

- [ ] **W5-08 · Backup and restore** `[PAR-035]` · Template H · `@kwivajs/cli`
  - [ ] `kwiva backup [--disk] [--keep]` dumps the database and storage archive, optionally encrypted; `kwiva backup:restore` requires confirmation.
  - [ ] Tests: PGLite dump/restore if feasible, otherwise a fake dumper contract; storage round-trip.
  - [ ] Docs: `cli-reference.md` + deployment doc.

- [ ] **W5-09 · Micro-helpers** `[PAR-036]` · Template H · `@kwivajs/core`
  - [ ] `process(command, args, options)` over `Bun.spawn` with a test fake, `benchmark(fn)`, `lottery(odds)`, `sleep(ms)` (test-controllable).
  - [ ] Skip URI/Number/string helpers (native or deliberately delegated).
  - [ ] Tests + helper docs.

### W6 — Exploratory decisions (P3, ADR-gated)

Each task ends in an ADR that adopts or rejects; no code lands without an accepted ADR.

- [ ] **W6-01 · GraphQL adapter** `[PAR-037]`
  - [ ] Decision input: users asking for GraphQL, schema-from-contracts feasibility, engine choice, federation cost.
  - [ ] If adopted: `@kwivajs/graphql` maps models/contracts to a schema and seals one engine; tests for schema snapshot + query + auth context.
  - [ ] If rejected: record the reason in the ADR and in the non-goals of this plan.

- [ ] **W6-02 · CQRS/event sourcing** `[PAR-038]`
  - [ ] Decision input: whether services/events/workflows are insufficient, naming (CLI `defineCommand` is taken), event-store durability.
  - [ ] If adopted: aggregate/event-store primitives in `@kwivajs/events` + `@kwivajs/data`; replay tests.
  - [ ] If rejected: document the mapping (commands → services, queries → services, sagas → workflows).

- [ ] **W6-03 · Lazy modules** `[PAR-039]`
  - [ ] Measure boot cost first. If a real app exceeds the budget, add a `lazy` module option with dynamic import; otherwise reject and record the measurement.
  - [ ] Tests: route still resolves, module initializes once.

- [ ] **W6-04 · gRPC transport** `[PAR-040]`
  - [ ] Only after W3-05 proves the transport base; proto loading, server/client, error mapping, health.
  - [ ] ADR for the engine; in-process integration test.

- [ ] **W6-05 · File-based API routes** `[PAR-055]`
  - [ ] Decision input: does a `src/app/http/routes/**` convention (method suffixes, route groups) add value over explicit `defineController` discovery, or fragment the app tree? Compare Elysia autoroutes and Nitro's `routes/`.
  - [ ] If adopted: discover `defineRoute`/controller exports from the folder, add a generator, and document precedence against controllers. If rejected: record it in the ADR and non-goals.

- [ ] **W6-06 · Compatibility date** `[PAR-056]`
  - [ ] Decide whether `@kwivajs/deploy` presets need a dated behavior switch (Nitro's model) before the Vercel/Cloudflare/Neon packages ship. If yes: one config key, documented semantics, and a test that a preset reads it. If no: record why.

### W7 — Server-framework parity (Elysia, Hono, Nitro, H3)

The second research batch. Items here reuse the HTTP code paths from W1/W4; the wave exists for traceability. Start after W0-05 reconciles the Elysia engine record.

- [x] **W7-01 · Route rules + HTTP cache** `[PAR-041, PAR-042]` · Template S + H · `@kwivajs/http`
  - [ ] ADR: rule precedence (specificity merge, `false` reset), method-scoped keys, runtime overrides, cache key scheme and request narrowing.
  - [ ] `src/config/routes.ts`: `headers`, `redirect`, `proxy`, `cors`, `cache`, `swr`, `prerender`; expose merged rules as `ctx.routeRules`.
  - [ ] Apply rules in the pipeline before the handler (cors → headers → redirect → proxy → cache) and document the order.
  - [ ] Cache helpers: weak ETag, `Cache-Control`, `Vary`, `X-Cache`, 304 handling, in-flight dedupe, tag invalidation, `cached()` for handlers and functions.
  - [ ] Never cache responses carrying `authorization` or session cookies unless the rule allowlists them.
  - [ ] Tests: precedence, method scope, 304, SWR stale window, bypass, invalidation, tenant keys.
  - [ ] Docs: `11-server.md#caching` + `#route-rules`.

- [x] **W7-02 · Security/response middleware** `[PAR-043, PAR-052]` · Template H · `@kwivajs/http`
  - [ ] `secureHeaders()` extension with a CSP nonce shared with page rendering; compression negotiation; `requestId()` (`ctx.requestId`, accept/inject); `timeout(ms)`; `trailingSlash()`; `ipRestriction({ allow, deny })`.
  - [ ] Server-Timing API (`ctx.timing`, `withTiming`) and `writeEarlyHints()` where Bun supports 103.
  - [ ] Tests request-level for each middleware, including the CSP nonce in rendered HTML.
  - [ ] Docs: `11-server.md#built-in-middleware`.

- [x] **W7-03 · Static asset serving polish** `[PAR-044]` · Template H · `@kwivajs/http` + `@kwivajs/cli`
  - [ ] Weak ETag/`Last-Modified`, `If-None-Match`/304, single `Range`/206/416, precompressed gzip/brotli variants emitted by the build, traversal-safe path handling.
  - [ ] Tests with `server.handle` and a fixture asset dir; fuzz encoded traversal paths.
  - [ ] Docs: `12-ui.md#assets` or `11-server.md`.

- [x] **W7-04 · Proxy helpers** `[PAR-045]` · Template H · `@kwivajs/http`
  - [ ] `proxy(request, target)`, `proxyRequest(ctx, target)`, forwarded-header filtering (drop hop-by-hop, cookie/authorization by default), internal dispatch for targets starting with `/`.
  - [ ] Tests against a fake upstream; header assertions.
  - [ ] Docs: `11-server.md`.

- [x] **W7-05 · KV mounts + server assets** `[PAR-046, PAR-059]` · Template S · `@kwivajs/core` + `@kwivajs/storage`
  - [ ] `kv.mount(base, driver)` / `unmount(base)` on the Keyv facade, `$development` override, typed scoped views (reuse `KvView`).
  - [ ] Driver matrix documented; default stays memory/file/redis/postgres; no new engine without an ADR.
  - [ ] `assets:server` disk over `@kwivajs/storage` for bundled server assets.
  - [ ] Tests: mount/unmount, override, isolation between namespaces, asset read.
  - [ ] Docs: `10-database.md#cache-and-kv`.

- [x] **W7-06 · Prerender + serverFetch** `[PAR-047, PAR-048]` · Template H · `@kwivajs/cli` + `@kwivajs/http`
  - [ ] `kwiva build --prerender` walks static pages and cacheable GET routes, writes output, reports skipped dynamic routes.
  - [ ] `serverFetch(path, init)` reuses the in-process client transport outside tests.
  - [ ] Tests: prerendered file content, skip report, serverFetch round-trip.
  - [ ] Docs: `cli-reference.md`.

- [x] **W7-07 · File-upload validation** `[PAR-049]` · Template H · `@kwivajs/http` + `@kwivajs/storage`
  - [ ] Valibot helpers for file MIME/size/extension (and image dimensions if W2-06 ships), multipart parsing into storage, contract usage example.
  - [ ] Tests: accepted/rejected multipart bodies.
  - [ ] Docs: `11-server.md#api-design`.

- [x] **W7-08 · Agent-first CLI** `[PAR-050]` · Template H · `@kwivajs/cli`
  - [ ] `kwiva routes --json`, `kwiva request <path> [--method] [--json]`, `kwiva snapshot`, `kwiva diff`, `kwiva benchmark`.
  - [ ] Snapshot format is replayable; diff exits non-zero on behavior change.
  - [ ] Tests: JSON schema of routes, command output, snapshot/diff round-trip.
  - [ ] Docs: `cli-reference.md`.

- [x] **W7-09 · Auth and misc HTTP primitives** `[PAR-051, PAR-054, PAR-058]` · Template H · `@kwivajs/http`
  - [ ] `basicAuth()` / `requireBasicAuth()`, `bearerAuth()`; generic JSON-RPC handler; chunked cookies; request fingerprint; `QUERY` method + `Accept-Query`.
  - [ ] Tests per helper.
  - [ ] Docs: `11-server.md`.

- [x] **W7-10 · JSX streaming** `[PAR-053]` · Template H · `@kwivajs/ui`
  - [ ] `Suspense`/`ErrorBoundary` streaming for pages, compatible with the existing render pipeline and hydration.
  - [ ] Tests: fallback then resolved chunk, error boundary, hydration seed.
  - [ ] Docs: `12-ui.md`.

- [x] **W7-11 · Dev proxy** `[PAR-057]` · Template H · `@kwivajs/cli`
  - [ ] `devProxy` option in the dev server config; forwards to a target and preserves headers.
  - [ ] Tests: proxy round-trip in dev.
  - [ ] Docs: `cli-reference.md`.

### Panel coordination (no new tasks)

M12 already owns: queue dashboard, devtools inspector, health/ops screens, audit viewer, notification center, media library UI, import/export screens, Panel search. This plan only defines the seams those screens consume (W1-05, W2-02, W2-05, W2-06, W3-01, W4-02, W5-04, W5-06). Panel must not create a second table, notification service, or image pipeline.

### Cloud coordination (no new tasks)

`@kwivajs/deploy`, `@kwivajs/cloud`, `@kwivajs/neon`, `@kwivajs/cloudflare`, `@kwivajs/vercel` consume W1-03 (health), W4-02 (observability) and W4-04 (webhooks). Nitro's platform rule emission (generated `_headers`/`_redirects`/routing JSON) and PAR-056 compatibility date are hooks for those packages, not work here. Cloud plans own the rest; this plan does not duplicate them.

## 10. Cross-cutting gates

Every task must leave these green:

- [ ] `engine-imports.test.ts` — each new engine imported only by its adapter package; seal entries added in the same PR.
- [ ] `graph.test.ts` — every new `@kwivajs/*` edge declared; no cycle; core has zero deps; no unused runtime deps.
- [ ] `barrel-surface.test.ts` — snapshot updated only additively; no symbol removed.
- [ ] `size-budget.test.ts` — baseline may only shrink; split files before exceeding 400 lines / 80-line functions.
- [ ] `folder-convention.test.ts` — every new `src` domain folder has `index.ts`.
- [ ] `definex-surface.test.ts` — every new public construct is an allowlisted `defineX`; adapters are not.
- [ ] `07-feature-catalog.md` and `06-package-map.md` updated in the same PR as the code.
- [ ] `project-structure.md` updated for every new default folder.
- [ ] Changeset present for every touched package.
- [ ] `bun run ci` green.

## 11. Risks and open questions

| Risk                                                                   | Likelihood            | Mitigation                                                                                           |
| ---------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------- |
| Package proliferation outpaces maintenance                             | Medium                | Demand-driven waves; one package per provider; reuse the adapter template and contract tests.        |
| New default folders bloat `defineApp` discovery                        | Medium                | Each folder is opt-in by file presence; measure boot cost; lazy consideration in W6-03.              |
| Panel and framework duplicate notifications/audit/media                | High if uncoordinated | Explicit coordination rows; Panel consumes framework seams.                                          |
| Engine additions (image, OTel, Playwright, PDF, brokers) violate seals | Medium                | ADR + seal entry in the same PR; `engine-imports` gate.                                              |
| Model IR change for vector fields is not additive                      | Medium                | ADR and additive `FieldKind` only; `MODEL_IR_VERSION` stays 1.                                       |
| External-service tests are flaky or impossible in CI                   | High                  | Fake-first contract tests; real integration opt-in and documented.                                   |
| Billing scope explodes                                                 | High                  | ADR fixes the first provider and the exact scope; entitlements only, no tax engine.                  |
| GraphQL/CQRS consume effort with little use                            | Medium                | W6 decision gates; default is rejection.                                                             |
| pgvector unavailable on a target host                                  | Medium                | Capability check, `kwiva doctor`, clear error code, FTS remains the fallback.                        |
| `SearchConfig` widening breaks existing configs                        | Low                   | Union with `postgres` default; additive validator tests.                                             |
| Adapter naming drifts                                                  | Low                   | Follow existing `@kwivajs/mail-resend` / `@kwivajs/jobs-pg-boss` convention: `<concern>-<provider>`. |
| Elysia engine record drifts from code                                  | High                  | W0-05 reconciles ADR-0011 against the Bun.serve kernel before W7.                                    |
| Route rules become a mini-CDN with unclear precedence                  | Medium                | Closed rule set; precedence ADR; no third-party rule plugins.                                        |
| KV mount expansion outpaces driver maintenance                         | Medium                | Demand-driven drivers; contract tests; memory/file/redis/postgres stay the defaults.                 |
| Static-asset changes reintroduce traversal bugs                        | Medium                | Path canonicalization plus fuzz tests; reuse storage's safe-key rules.                               |
| Agent-first CLI becomes a maintenance surface                          | Low                   | Thin wrappers over `route:list` and the in-process client; JSON output is the contract.              |

Open questions to resolve in ADRs, not in code:

1. Notifications: separate package or mail extension? Does Panel's notification service become a channel?
2. Feature flags: own package or a core facade like cache/KV?
3. Audit: framework package or Panel-owned sink?
4. Image engine: Bun-native, sharp, or another sealed library?
5. Billing: Stripe first? Where is the line against Better Auth's billing plugin?
6. Search drivers: are Meilisearch/Typesense worth it while Postgres FTS is solid?
7. Broker transports: split by concern or one `bus-*` package per broker?
8. GraphQL: adopt or reject?
9. CQRS/event sourcing: adopt or reject?
10. PDF engine: headless browser vs library?
11. Route rules: config section only, or per-route options too? What is the precedence model?
12. KV mounts: allowed in production, or development-only?
13. File-based API routes: adopt or reject?
14. Compatibility date: needed before cloud presets?
15. Elysia: is ADR-0011 superseded by the Bun.serve kernel, or is the kernel a temporary refactor?

## 12. Definition of done

The plan is complete when:

- [ ] Every register item has a final state: shipped, rejected by ADR, or deferred with a reason.
- [ ] Coverage claims in §4 are still true (no task re-implemented an existing feature).
- [ ] All new constructs appear in the catalog with a `make:` generator and a gate test.
- [ ] All new packages appear in the package map and the graph gate.
- [ ] All new engines appear in the engine-seal gate and an ADR.
- [ ] The model IR remains additive-only.
- [ ] `bun run ci` is green on main after each wave.
- [ ] The research inputs are summarized in Appendices A–C so a future agent can re-run the comparison without the original session.

---

## Appendix A — Laravel mapping summary

Full inventory: ~300 features/packages (Laravel 13.x). Condensed verdicts:

| Laravel group                                                                                                | Verdict                   | Notes                                                                     |
| ------------------------------------------------------------------------------------------------------------ | ------------------------- | ------------------------------------------------------------------------- |
| Container, providers, config, macros, helpers, collections                                                   | Covered                   | Laravel-shaped kernel, typed config, curated Collection.                  |
| Routing, middleware, controllers, validation, responses, sessions, CSRF, views                               | Covered                   | Contracts replace form requests; pages replace Blade.                     |
| Eloquent, relations, casts, observers, scopes, migrations, seeders, factories, pagination, transactions, FTS | Covered                   | `defineModel` + Kysely; `with`, scopes, soft deletes verified.            |
| Auth, gates, policies, 2FA, social login, API tokens                                                         | Covered                   | Better Auth + `definePolicy`/`defineGate`.                                |
| Queues, jobs, chains, batches, middleware, scheduler, failed jobs                                            | Covered                   | pg-boss/memory, cron scheduler.                                           |
| Events, listeners, subscribers, broadcasting, channels, presence, Echo                                       | Covered                   | In-process WS; external drivers are PAR-016.                              |
| Mail, Markdown, attachments, transports                                                                      | Covered                   | SMTP/Resend/memory/console; extra transports are PAR-015.                 |
| Storage, disks, uploads, signed URLs                                                                         | Covered                   | Six drivers, tenant prefixes, fakes.                                      |
| Cache, rate limiting, logging, errors                                                                        | Covered                   | Tags, single-flight, evlog, typed errors.                                 |
| Collections and array/data helpers                                                                           | Covered                   | String helpers deliberately not ported.                                   |
| Frontend: Vite, Folio, Inertia, Wayfinder, Echo, Head                                                        | Covered differently       | Bun.build, file-based pages, soft nav, typed client, WS hooks, page head. |
| Livewire, Volt, Blade                                                                                        | Rejected                  | Different UI model.                                                       |
| Notifications                                                                                                | **Adaptable**             | PAR-005.                                                                  |
| Localization                                                                                                 | **Adaptable**             | PAR-004.                                                                  |
| HTTP client                                                                                                  | **Adaptable**             | PAR-001.                                                                  |
| Feature flags (Pennant)                                                                                      | **Adaptable**             | PAR-008.                                                                  |
| Billing (Cashier/Spark)                                                                                      | **Adaptable**             | PAR-019.                                                                  |
| Audit/activity log                                                                                           | **Adaptable**             | PAR-010.                                                                  |
| Settings                                                                                                     | **Adaptable**             | PAR-009.                                                                  |
| Image manipulation                                                                                           | **Adaptable**             | PAR-011.                                                                  |
| Vector similarity                                                                                            | **Adaptable**             | PAR-006.                                                                  |
| Scout/search drivers                                                                                         | **Adaptable**             | PAR-014.                                                                  |
| External broadcasting drivers                                                                                | **Adaptable**             | PAR-016.                                                                  |
| REST query builder (Spatie)                                                                                  | **Adaptable**             | PAR-007.                                                                  |
| Media library, sluggable, tags                                                                               | **Adaptable**             | PAR-033, PAR-034.                                                         |
| Backup                                                                                                       | **Adaptable**             | PAR-035.                                                                  |
| PDF/Excel                                                                                                    | **Adaptable**             | PAR-031.                                                                  |
| JSON:API                                                                                                     | **Adaptable**             | PAR-032.                                                                  |
| Tinker, Precognition, Dusk                                                                                   | **Adaptable**             | PAR-028, PAR-030, PAR-029.                                                |
| Process/benchmark/lottery/sleep                                                                              | **Adaptable (small)**     | PAR-036.                                                                  |
| Horizon, Telescope, Pulse, Nova, Spark                                                                       | Panel/ops already planned | Coordinated, not duplicated.                                              |
| Forge, Vapor, Cloud, Nightwatch, Envoy                                                                       | Cloud plan owns           | Consumes W1-03/W4-02.                                                     |
| Sail, Homestead, Valet, Herd, Octane, Pint, Pest, PHPStan, Composer                                          | Not applicable            | Different runtime/tooling.                                                |
| MongoDB, Memcached, DynamoDB, FTP/SFTP                                                                       | Rejected/deferred         | Postgres + Redis; storage drivers on demand.                              |

## Appendix B — NestJS mapping summary

Full inventory: ~250 items (NestJS 12.x). Condensed verdicts:

| NestJS group                                                                                       | Verdict                         | Notes                                                                             |
| -------------------------------------------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------- |
| Modules, controllers, providers, DI, scopes, middleware, guards, pipes, filters, execution context | Covered conceptually            | `defineModule`, `defineController`, DI, policies, contracts, `KwivaError`, `ctx`. |
| Decorators, `Reflector`, metadata, RxJS interceptors                                               | Rejected                        | Folder discovery + `defineX`; middleware/async iterators.                         |
| HTTP platform adapters, CORS, cookies, sessions, CSRF, uploads, streaming, SSE, static             | Covered                         | Elysia sealed; SSE present.                                                       |
| Helmet, compression, raw body, trusted proxies                                                     | **Adaptable**                   | PAR-002, PAR-022.                                                                 |
| WebSockets, gateway lifecycle, WS pipeline                                                         | Covered                         | WS routes, channels, presence, client hooks.                                      |
| GraphQL (code/schema first, federation, subscriptions)                                             | Gated                           | PAR-037 (default reject).                                                         |
| Microservices transports (TCP/Redis/MQTT/NATS/RabbitMQ/Kafka/gRPC), hybrid apps                    | **Adaptable**                   | PAR-018, PAR-040.                                                                 |
| `@nestjs/config`, Swagger, event-emitter, schedule, cache-manager                                  | Covered                         | Config sections, OpenAPI, events, tasks, cache/KV.                                |
| Bull/BullMQ                                                                                        | **Adaptable**                   | PAR-017.                                                                          |
| HTTP client packages                                                                               | **Adaptable**                   | PAR-001.                                                                          |
| `@nestjs/i18n`                                                                                     | **Adaptable**                   | PAR-004.                                                                          |
| `@nestjs/mail`, `@nestjs/storage`                                                                  | Covered                         | `@kwivajs/mail`, `@kwivajs/storage`.                                              |
| ValidationPipe, Standard Schema                                                                    | Covered                         | `defineContract`; Nest 12 now converges on Standard Schema.                       |
| `@nestjs/cqrs`, sagas, event sourcing                                                              | Gated                           | PAR-038.                                                                          |
| `@nestjs/authentication`, authorization, Passport, JWT, CASL                                       | Covered                         | Better Auth + policies/gates.                                                     |
| Throttler                                                                                          | Covered                         | `rateLimit()`.                                                                    |
| Resilience, idempotency, locks, webhooks, Terminus                                                 | **Adaptable**                   | PAR-027, PAR-021, PAR-012, PAR-022, PAR-003.                                      |
| Outbox, workflows                                                                                  | Covered                         | Event/job outbox, `defineWorkflow`.                                               |
| Observe/APM, OTel, Sentry, Prometheus, Pino/Winston                                                | **Adaptable** (logging covered) | PAR-020; evlog is the logger.                                                     |
| Devtools inspector                                                                                 | Panel M12                       | Coordinated.                                                                      |
| CLI, schematics, monorepo, libraries, REPL, deploy                                                 | Mostly covered                  | `kwiva` CLI; REPL is PAR-028; deploy is cloud plan.                               |
| Testing module, Jest/Vitest, supertest                                                             | Covered                         | `@kwivajs/testing`; browser E2E is PAR-029.                                       |
| TypeORM, Sequelize, Mongoose, Prisma, MikroORM, Drizzle, Elasticsearch                             | Rejected (concepts only)        | One Kysely data layer; search drivers are PAR-014.                                |
| class-validator/transformer, reflect-metadata, RxJS                                                | Rejected                        | Standard Schema + plain functions.                                                |
| AdminJS, nestjs-query, nestjs-paginate, bull-board                                                 | Panel or **Adaptable**          | Panel M12; PAR-007.                                                               |
| KafkaJS, BullMQ, Temporal, serverless, Next.js, Supabase, Hono, Azure                              | Adapt/planned/rejected          | PAR-018/017, workflows covered, cloud plan, rejected otherwise.                   |

## Appendix C — Server-framework mapping summary (Elysia, Hono, Nitro, H3)

Full inventories: ~200 Elysia rows (1.4 / 2 RC), ~150 Hono rows (5.x), ~200 Nitro rows (3.x) and ~150 H3 rows (2.x). Condensed verdicts:

| Area                              | Elysia             | Hono         | Nitro              | H3                 | Verdict                                                                                 |
| --------------------------------- | ------------------ | ------------ | ------------------ | ------------------ | --------------------------------------------------------------------------------------- |
| Routing, params, groups, mounting | ✅                 | ✅           | ✅ file-based      | ✅                 | Covered by `defineController`/`defineRoute`, modules; file-based API routes are PAR-055 |
| Middleware and lifecycle          | ✅                 | ✅           | ✅                 | ✅                 | Covered by `defineMiddleware` + pipeline                                                |
| Validation                        | ✅ Standard Schema | ✅ adapters  | ✅ Standard Schema | ✅ Standard Schema | Covered by `defineContract`                                                             |
| Context and request API           | ✅                 | ✅           | via H3             | ✅                 | Covered by `ctx`                                                                        |
| Responses, streaming, SSE         | ✅                 | ✅           | via H3             | ✅                 | Covered; JSX streaming is PAR-053                                                       |
| WebSocket                         | ✅                 | ✅           | ✅                 | ✅                 | Covered by `api.ws()` async generators                                                  |
| Cookies and sessions              | ✅                 | ✅           | via H3             | ✅ Iron            | Better Auth; Iron sessions rejected                                                     |
| Static assets                     | ✅                 | ✅           | ✅                 | ✅                 | Assets exist; ETag/Range/precompression is PAR-044                                      |
| KV / storage                      | —                  | —            | ✅ unstorage       | —                  | `storage` + cache/KV; mounts are PAR-046                                                |
| Cache and route rules             | —                  | ✅           | ✅                 | ✅                 | Route/response cache exists; rules + conditional requests are PAR-041/042               |
| Security headers, compression     | ✅                 | ✅           | partial            | partial            | PAR-043                                                                                 |
| Proxy helpers                     | —                  | ✅           | ✅                 | ✅                 | PAR-045                                                                                 |
| Tasks and scheduling              | cron plugin        | —            | ✅                 | —                  | `defineTask` + scheduler; CLI wiring is M8                                              |
| Deployment presets                | adapters           | adapters     | ✅ ~40 presets     | adapters           | Bun-first + cloud plan                                                                  |
| OpenAPI                           | ✅                 | ✅           | ✅                 | —                  | Contracts → OpenAPI + Scalar                                                            |
| Typed client                      | Eden               | `hc`         | —                  | —                  | `client` singleton + data hooks                                                         |
| JSX / UI                          | html plugin        | ✅ JSX       | renderer           | html               | `definePage`, layouts, islands                                                          |
| Testing                           | `handle()`         | `testClient` | Vitest env         | `app.request`      | `@kwivajs/testing`                                                                      |
| CLI / agent DX                    | CLI                | ✅ agent CLI | CLI                | CLI                | `kwiva` CLI; agent commands are PAR-050                                                 |
| Plugins / runtime hooks           | ✅                 | middleware   | ✅                 | ✅                 | Config sections + `defineX` discovery; runtime plugin systems rejected                  |
| Runtime adapters                  | ✅                 | ✅           | ✅                 | ✅                 | Bun-first; Vercel/Cloudflare via cloud plan; rest rejected                              |
| File-based API routes             | autoroutes         | —            | ✅                 | —                  | PAR-055 decision                                                                        |
| KV / database connectors          | —                  | —            | ✅ many            | —                  | Postgres-first; KV adapters demand-driven                                               |

Engine note: Elysia is the documented HTTP engine (ADR-0011) and the reference for the HTTP layer's design, but the current `@kwivajs/http` package is Bun.serve-native with no Elysia dependency. W0-05 resolves that record before W7 work begins.
