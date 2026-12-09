# 02 — Competitive analysis of the six reference frameworks

**Spec baseline:** [`docs/research/`](../../docs/research/) (archived engine research),
[`docs/framework/04-stack-decision.md`](../../docs/framework/04-stack-decision.md)

Research conducted 2026-12-03 against official documentation. Versions and
sources are recorded because "framework X does Y" claims go stale quickly.

## Sources and versions

| Framework             | Version / doc set consulted                                                                    | Primary source                                                                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Laravel               | 12.x docs (site notes 13.x available)                                                          | `https://laravel.com/docs/12.x` · `https://laravel.com/docs/12.x/container` · `/artisan` · `/providers` · `/queues`                                                   |
| NestJS                | current docs (v11+; "See Version 11" link on home)                                             | `https://docs.nestjs.com/` · `/providers` · `/modules` · `/guards` · `/interceptors` · `/pipes` · `/fundamentals/injection-scopes` · `/fundamentals/lifecycle-events` |
| Hono                  | current docs (site does not version-mark)                                                      | `https://hono.dev/docs/` · `/docs/concepts/routers` · `/docs/concepts/middleware`                                                                                     |
| Elysia                | Elysia 2 docs announced at `https://next.elysiajs.com`; marketing site `https://elysiajs.com/` | `https://elysiajs.com/` (schema as single source of truth, Standard Schema, Eden, OpenAPI, macros)                                                                    |
| AdonisJS              | v7 (`/v6-to-v7` upgrade guide present)                                                         | `https://docs.adonisjs.com/guides/introduction` · `/folder-structure` · `/reference/application`                                                                      |
| Nitro                 | v3 (migration guide; Node ≥22.22)                                                              | `https://nitro.build/guide` (v2→v3 migration, H3 v2, presets, KV/cache/task subpaths)                                                                                 |
| Benchmark methodology | repository HEAD, 263 commits                                                                   | `https://github.com/SaltyAom/bun-http-framework-benchmark`                                                                                                            |

Kwiva's engine versions come from its manifests: `elysia@2.0.0-beta.30`
(`packages/http/package.json:37`), `kysely@^0.29.6`
(`packages/data/package.json:37`), `keyv@^6` (`packages/core/package.json:64`),
`pg-boss@^12.38.2` (`packages/jobs-pg-boss/package.json:32`),
`files-sdk@^3.1.2` (`packages/storage/package.json:32`).

## Per-framework architectural lessons

### Laravel — what it does exceptionally well

- **Service container as the centre of gravity.** The docs frame Laravel as a
  progressive framework whose core value is "thorough dependency injection"
  and an expressive database layer; the container is listed as required reading
  immediately after installation.
- **Convention with predictable file locations.** The docs explicitly note
  that conventions make AI-assisted generation reliable: "when you ask an AI
  agent to add a controller, it knows exactly where to place it". Kwiva's
  `make:*` generators plus default folders already target this.
- **One CLI for the whole lifecycle.** `laravel new`, `composer run dev`,
  `php artisan migrate` — one entry point for scaffolding, development, and
  operations. Kwiva's `kwiva` CLI exists but has a broken published binary
  ([17-cli-and-tooling.md](17-cli-and-tooling.md), R-02).
- **Config and environment separation.** Every config file is documented;
  `.env` holds machine-specific values. Kwiva mirrors this with
  `src/config/*.ts` + `env()` overrides (`core/src/config/loader.ts`).

**Do not copy:** PHP facades, service-provider boot/register phases as
runtime ceremony, Eloquent's dynamic magic.

### NestJS — what it does exceptionally well

- **Architecture as the product.** The docs say Nest's reason to exist is that
  other libraries "don't effectively solve the main problem of architecture":
  modules, providers, guards, interceptors, pipes, exception filters, and a
  documented execution context.
- **Explicit lifecycle contracts.** `OnModuleInit`, injection scopes
  (singleton/request/transient), circular-dependency guidance, async providers,
  and lifecycle events are first-class documentation topics.
- **Testing as a first-class seam.** Testing module and dependency overrides
  are core docs, not an appendix.

**Do not copy:** decorators + `reflect-metadata`, Angular-style module ceremony
for small apps, the `node:http` adapter stack. Kwiva's equivalent discipline
should be expressed through `defineX` registration + types (R-08).

### Hono — what it does exceptionally well

- **Router design is the performance story.** The docs state `RegExpRouter`
  matches with one prebuilt regex "not using linear loops"; `SmartRouter`
  composes multiple routers; `LinearRouter` optimizes fast startup for
  per-request-initialized environments. That is a concrete, explainable
  performance design, not a benchmark slogan.
- **Web Standards as the portability mechanism.** Zero dependencies, web-standard
  `Request`/`Response`, `hono/tiny` under 14 KB.
- **Lean context and helpers.** `c.text`, `c.json`, cookie/stream helpers and
  RPC mode (`hc`) are small and composable.

**Adapt:** precompute route structure at boot; keep `ctx` small and explicit;
prefer native `Request`/`Response`. **Reject:** multi-runtime portability as a
Kwiva goal — Bun is the target.

### Elysia — what it does exceptionally well

- **Schema as the single source of truth.** The docs describe one schema driving
  validation, type inference, OpenAPI, and client communication; Standard
  Schema support means Zod/Valibot/ArkType/Effect plug in.
- **Compile-time route metadata.** Macros (`resolve`, `derive`), type-level
  plugin encapsulation and Eden's typed client are the mechanism by which
  ergonomics and speed coexist.
- **Bun-native without being Bun-locked.** The docs explicitly say optimized
  for Bun but built on Web Standards.

**Adapt:** precomputed route metadata, schema reuse, typed client, and
Standard Schema. **Critical question for Kwiva:** Kwiva already _uses_ Elysia
as its router but bypasses its compiled validation path
(`server/mount.ts:93-95`). Adopting Elysia's ideas means either handing schemas
to Elysia or precomputing Kwiva's own — not paying for both (R-06).

### AdonisJS — what it does exceptionally well

- **Cohesive, "practical, not overengineered" backend framework.** The docs
  contrast it with NestJS: "No decorators everywhere, no dependency injection
  containers to configure". That is almost exactly Kwiva's stated identity.
- **Ownership of core features.** Auth, uploads, caching, rate limiting,
  migrations, seeders, factories, and ORM are maintained together under one
  quality bar — the "batteries included" model Kwiva's 19 packages emulate.
- **Stable conventions and semver across the ecosystem.**

**Adapt:** project layout, migration/seeder/factory ergonomics, and the
"practical over enterprise" stance. **Reject:** Node-only runtime assumptions.

### Nitro — what it does exceptionally well

- **Deployment presets as a first-class concept.** v3 updates presets for
  Cloudflare, Vercel, Netlify, Deno, Azure and serverless targets; route rules
  moved to `h3-rules`; web-standard H3 v2 (`Request`/`Response`/`Headers`).
- **Storage/cache/task subpaths** (`nitro/kv`, `nitro/cache`, `nitro/task`) and a
  plugin/hook model.
- **Explicit over implicit:** v3 removed auto-imports and directory scanning is
  opt-in — a lesson in DX honesty that Kwiva should note.

**Adapt only:** explicit config, deployment documentation, and the idea that
environment-specific execution belongs outside the request path. **Reject:**
preset/portability machinery; it conflicts with Bun-first and would widen the
runtime seam without a compelling reason.

## Architectural mistakes Kwiva should avoid

1. Treating the 25-file feature catalogue as a checklist to complete.
2. Adding a container because NestJS has one, without deciding what problem it
   solves in Kwiva (R-08).
3. Running two validation pipelines (Elysia's and Kwiva's) or two middleware
   systems.
4. Global mutable state that makes multi-app tests order-dependent (R-03).
5. Factories for passthrough configuration — `configureX`, not `defineX`
   (coding standard rule 6).
6. Unmeasured performance claims.

## What Kwiva can deliver more elegantly

- A single `defineX` surface with compile-time type inference and no decorators.
- One boot seam (`bootAppFromRoot`) shared by dev server, tests and production.
- Kysely-compiled SQL without a second SQL construction system.
- Explicit, additive model IR with frozen contract and version marker.
- Bun-native primitives (Bun.serve via Elysia, Bun.file streams, Bun SQL) behind
  sealed packages.

## Proposed identity conclusion

Kwiva's defensible niche is **the cohesive application framework for Bun** —
closer to Laravel/AdonisJS in developer experience, closer to Hono/Elysia in
runtime shape, with NestJS-level explicitness expressed through types and
factories rather than decorators. See [01-framework-identity.md](01-framework-identity.md).
