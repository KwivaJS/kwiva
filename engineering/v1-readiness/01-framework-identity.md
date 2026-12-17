# 01 — Framework identity

**Spec baseline:** [`docs/framework/01-executive-summary.md`](../../docs/framework/01-executive-summary.md),
[`ADR-0009`](../../docs/framework/adr/ADR-0009-definex-surface-covenant.md),
[`AGENTS.md`](../../AGENTS.md)

## The one-paragraph answer

Kwiva should be a **Bun-native, convention-driven application framework with a
lean HTTP core and a sealed engine boundary**: developers declare applications
with `defineX` factories in predictable folders, get end-to-end types and
batteries (ORM, auth, jobs, events, mail, storage, search, MCP, SSR, typed
client), and run on a request pipeline that is compiled once at boot and does as
little as possible per request. Its identity is Laravel's cohesiveness,
NestJS's explicit boundaries, Hono/Elysia's runtime leanness, AdonisJS's
completeness — **without** decorators, reflection, a portability layer, or a
feature catalogue used as a scorecard.

## What Kwiva already is (evidence)

- 19 `@kwivajs/*` packages; `core` has zero `@kwivajs/*` deps; graph is acyclic and
  enforced (`test/functionality/graph.test.ts:72-127`).
- 23 public `defineX` factories allowlisted and snapshot-gated
  (`test/functionality/definex-surface.test.ts:9-33`); six provider-adapter
  factories are explicitly forbidden (`:35-42`).
- Convention-based assembly: `defineApp` returns an additive record and
  discovery reads default folders (`core/src/app/define-app.ts:40-63`,
  `ADR-0013`).
- Engines are sealed: Elysia in `@kwivajs/http`, Kysely/PGLite/Bun.SQL in
  `@kwivajs/data`, evlog/Keyv in `@kwivajs/core`, files-sdk in `@kwivajs/storage`,
  MCP v2 in `@kwivajs/mcp` (`engine-imports.test.ts:13-61`).
- Application completeness is real, not speculative: helpdesk example boots
  auth, jobs, events, mail, storage, cache/KV, search, MCP, auto-REST, SSR and
  OpenAPI through the shared boot seam
  (`examples/helpdesk-app/src/bootstrap/server.ts:84-120`).

## The identity tensions to resolve before v1

### 1. Batteries-included vs. lean runtime

Kwiva currently runs **two pipelines**: Elysia's router/lifecycle plus a Kwiva
`beforeHandle`/`afterHandle` pipeline that owns validation, middleware,
authorization and serialization. `packages/http/src/server/mount.ts:93-95`
states that route `detail` metadata is docs-only so "Elysia never validates
(the pipeline in `beforeHandle` stays authoritative)". This preserves one
canonical Kwiva contract, but it forfeits Elysia's compiled schema path and
adds per-request work. This is the central architectural decision of v1 — see
[13-routing-and-middleware.md](13-routing-and-middleware.md) and R-06/R-07 in
[19-v1-feature-recommendations.md](19-v1-feature-recommendations.md).

### 2. Convenience vs. explicitness

`AppContext` is a typed analogue of Laravel's container, but services are a
plain name→instance bag instantiated at boot
(`core/src/app/define-service.ts:69-81`) and resolved via WeakMap name binding
plus ambient `AsyncLocalStorage` (`:88-123`). There is no constructor injection,
no scopes, and no cycle detection. Either commit to a minimal explicit
container or commit to "explicit composition is the Kwiva way" — the current
half-way state is the worst of both. See
[12-dependency-injection.md](12-dependency-injection.md) and R-08.

### 3. Conventions vs. import-only APIs

Discovery is filesystem-based, but `defineApp`'s unit interfaces are empty
opaque seams (`core/src/app/define-app.ts:18-35`) and provider adapters are
config-selected rather than app-facing
(`docs/engineering-coding-standard.md:107-117`). That is a good idea executed
with weak compile-time feedback. A new developer cannot see from `defineApp`
which units exist or what they contribute.

### 4. Stability vs. engine currency

`@kwivajs/http` pins `elysia@2.0.0-beta.30`
(`packages/http/package.json:37`) while Elysia's public site advertises Elysia 2
as current (`https://elysiajs.com/`). Shipping 1.0 on a beta engine is a
credibility and supply risk (R-01).

## Proposed identity statement (for the v1 README)

> Kwiva is a Bun-first application framework. Apps are assembled from
> `defineX` declarations in conventional folders; engines stay sealed behind
> `@kwivajs/*` packages; the HTTP pipeline is compiled at boot, validates against
> Standard Schema, and exposes one typed context to controllers, services and
> pages. Kwiva values explicit composition, strong inference, predictable
> lifecycle, and measured runtime efficiency over decorators, reflection,
> portability layers, and feature parity.

## What Kwiva should deliberately not become

- **Not a NestJS clone.** No decorators, no reflection metadata, no module
  graph required to write a hello-world route.
- **Not a Nitro preset system.** Bun-first means no runtime abstraction layer
  whose lowest common denominator slows the primary target.
- **Not an Eloquent port.** Keep `defineModel`, Kysely as the SQL compiler, and
  additive model IR; do not reimplement PHP magic.
- **Not a feature-count competitor.** M12 Studio/ui-kit and cloud/AI feature
  specs stay deferred until v1 is credible.

## Cross-references

- Competitive lessons: [02-competitive-analysis.md](02-competitive-analysis.md)
- Scorecard: [22-v1-readiness-scorecard.md](22-v1-readiness-scorecard.md)
- Decisions ledger: [25-architectural-decisions.md](25-architectural-decisions.md)
