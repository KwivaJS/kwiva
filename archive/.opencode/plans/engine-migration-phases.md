# Engine Migration — Phased Implementation Plan

## Overview

Replaces the Nitro/h3/Drizzle/LogTape foundation with a **defineX-first** stack:
oRPC + Bun.serve + MikroORM + evlog + Vite (via `@kwiva/vite`), keeping
TanStack Router and Mantine. `@kwiva/http` is redefined **in place** (no new
package, no Hono/Elysia/Nitro). API routing is composed from `defineX`
factories — no API file-based route generation. The custom rou3 compose
pipeline is retired.

**Total batches:** 37 (M01–M37)
**Phases:** 8
**Critical path:** Plan+ADRs → Schema → Data → API runtime (oRPC) → Client → Vite/SSR → Integration → Cleanup

## Execution dependency graph

```
Phase 1: Plan + ADRs + Schema
  M01: Rewrite plan bundle (defineX/oRPC/Bun direction)   ─┐
  M02: Write ADR-0026 (oRPC + Bun.serve, no HTTP fw)       │
  M03: Write ADR-0027 (MikroORM as ORM engine)             ├─ parallel
  M04: Write ADR-0028 (oRPC + defineClient)                │
  M05: Write ADR-0029 (Valibot/Standard Schema)            │
  M06: Write ADR-0030 (evlog as logging engine)            ─┘
  M07: Write ADR-0031 + ADR-0032 (IR amendment, @kwiva/vite)  ── parallel
  M08: Rewrite @kwiva/schema (remove Field DSL + IR)       ── after ADRs

Phase 2: Data Layer
  M09: MikroORM entity adapter + defineModel v2            ── after M08
  M10: defineMigration + MikroORM migrations engine        ── after M09
  M11: defineSeeder over MikroORM EntityManager            ── after M09 (parallel with M10)

Phase 3: API Runtime — redefine @kwiva/http on oRPC
  M12: defineProcedure + retire compose/rou3 pipeline      ── after M08
  M13: defineController v2 (oRPC router namespace)         ── after M12
  M14: defineMiddleware v2 + defineMacro v2                ── after M12 (parallel with M13)
  M15: defineApp v2 — dispatcher + Bun.serve boot          ── after M12
  M16: Security + cache as oRPC plugins (CORS/rate/ETag)   ── after M12
  M17: OpenAPI from oRPC + error taxonomy/context port     ── after M12 (parallel with M13)
  M18: WebSocket (Bun native) + SSE + streaming parity     ── after M15

Phase 4: Client + React
  M19: defineClient (rename createClient, isomorphic)      ── after M13
  M20: oRPC TanStack Query utils + react data hooks        ── after M19
  M21: definePage loader context + SSR wiring              ── after M20

Phase 5: Vite + SSR Pages
  M22: @kwiva/vite pkg — dev SSR middleware + build + entry ── after M15, M21
  M23: Optional src/pages scan → route tree                ── after M22
  M24: SSR hydration + streaming integration               ── after M22 (parallel with M23)

Phase 6: Supporting Engines
  M25: defineAuth v2 — Better Auth web-standard handler    ── after M15
  M26: evlog integration in @kwiva/core (@orpc/evlog)      ── after M06, M12
  M27: defineService + defineJob + defineEvent             ── after M15 (services/queue/events)
  M28: definePolicy/Gate + defineMcpTool + defineStudioScreen ── after M15
  M29: CLI generators + defineConfig vite/server domains   ── after M09, M13, M19
  M30: @kwiva/files + @kwiva/email + UI Phosphor Icons     ── after M15

Phase 7: Integration + Example + Testing
  M31: Rewrite example app (01-todo-app)                   ── after M09, M13, M19, M25
  M32: Update @kwiva/testing harness                       ── after M09, M15, M19
  M33: Update ADRs 0002/0003/0016 + Gates + AGENTS.md      ── after all
  M34: Full test suite rewrite                             ── after all

Phase 8: Documentation + Cleanup
  M35: Update docs/framework/*                             ── after M34
  M36: Remove old engine dependencies                      ── after M34
  M37: Integration smoke tests + example app e2e           ── after M36
```

## Parallelism groups

| Group | Batches | Notes |
|---|---|---|
| Plan + ADRs | M01–M07 | M01 normally first (this document); the ADRs can go in parallel; M07 pairs ADR-0031 + ADR-0032 |
| Data layer | M09 → M10, M11 | M10/M11 parallel after M09 |
| API runtime | M12 → M13–M18 | M12 first, then M13/M14/M16/M17 largely parallel; M15 needs M12; M18 after M15 |
| Client layer | M19 → M20 → M21 | Sequential chain |
| Vite + SSR | M22 → M23, M24 | M23/M24 parallel after M22 |
| Supporting engines | M25–M30 | M25/M26/M27/M28/M30 after M15 (or M12); M29 after data+api+client; largely parallel |
| Integration | M31, M32 | M31 after M09/M13/M19/M25; M32 after M09/M15/M19 |
| Cleanup | M33–M37 | M33 parallel with M34; M35/M36 after M34; M37 last |

## Phase 1: Plan + ADRs + Schema

### M01 — Rewrite the plan bundle

**Files:** Rewrite `.opencode/plans/engine-migration.md`, `-phases.md`, `-gates.md`, `-risks.md`

**What changes:**
- New stack: defineX + oRPC + Bun.serve + MikroORM + BetterAuth + Mantine + TanStack Router + Vite
- No Hono/Elysia/Nitro; API composition via defineX (no API file routes)
- `createClient` → `defineClient`; pages keep optional `src/pages/` via `@kwiva/vite`
- Hono-based batches M01–M34 in the old plan are superseded by M01–M37

**Parallel:** Yes (ADRs M02–M07 can start once the direction is fixed)

---

### M02 — Write ADR-0026: defineX API runtime (oRPC + Bun.serve)

**Files:** Create `docs/framework/adr/0026-api-runtime-orpc-bun.md`

**MADR content:**
- Context: `@kwiva/http` currently owns Nitro/h3/rou3/unstorage/crossws and a custom `compose()` pipeline. Hono was considered and **rejected** by the stack decision (no HTTP framework).
- Decision: `@kwiva/http` is redefined in place around oRPC (`@orpc/server` routing/validation) and `Bun.serve` (transport). `defineApp.compose()` returns a web-standards dispatcher (oRPC prefix → OpenAPI → auth → static → SSR catch-all); `boot()` runs `Bun.serve`. The rou3 `compose()`/`RouteManifest` runtime is retired.
- Consequences: No Nitro presets, no Hono middleware ecosystem; owned middleware is re-expressed as oRPC middleware/plugins (CORS, rate limit via `@orpc/ratelimit`, cache, ETag). Lighter bundle, edge-native, one routing/validation runtime.

**Parallel:** Yes (with M03–M07)

---

### M03 — Write ADR-0027: MikroORM as ORM Engine

**Files:** Create `docs/framework/adr/0027-mikroorm-orm-engine.md`

**MADR content:**
- Context: Drizzle ORM is the current engine. MikroORM provides Unit of Work, Identity Map, Data Mapper, entity-level change tracking, auto-batched flush, and v7 edge support (`defineEntity` + `p`, pre-compiled functions).
- Decision: Replace `drizzle-orm`/`bun:sqlite` with `@mikro-orm/core` + `@mikro-orm/sql`. `@kwiva/data` owns the integration. MikroORM entities replace the Model IR as source of truth.
- Consequences: Entities are the schema definition (no more Field DSL). Unit of Work adds request-scoped context management.

**Parallel:** Yes (with M02, M04–M07)

---

### M04 — Write ADR-0028: oRPC + defineClient as RPC Layer

**Files:** Create `docs/framework/adr/0028-orpc-define-client.md`

**MADR content:**
- Context: `@kwiva/client` exports `createClient` (typed RPC inferred from models via structural types). oRPC provides contract-first, end-to-end type safety with automatic OpenAPI generation and TanStack Query integration.
- Decision: Replace `@kwiva/client`'s custom RPC with oRPC. `createClient` is renamed to `defineClient` (ADR-0019 parity) and becomes an isomorphic oRPC client (SSR in-process via `createRouterClient`, browser via `RPCLink`). Contracts/procedures define the API boundary.
- Consequences: Types flow contract/procedure → router → `defineClient` → hooks. No codegen.

**Parallel:** Yes (with M02, M03, M05–M07)

---

### M05 — Write ADR-0029: Valibot via Standard Schema

**Files:** Create `docs/framework/adr/0029-valibot-standard-schema-contracts.md`

**MADR content:**
- Context: oRPC defaults to Zod but supports Standard Schema. Kwiva uses Valibot.
- Decision: Use Valibot for oRPC contract/procedure schemas via Standard Schema. No switch to Zod.
- Consequences: Contracts use `v.object()`, `v.string()`, etc. Same validation library across the entire stack (shared with `definePage.validateSearch`).

**Parallel:** Yes (with M02–M04, M06, M07)

---

### M06 — Write ADR-0030: evlog as Logging Engine

**Files:** Create `docs/framework/adr/0030-evlog-logging-engine.md`

**MADR content:**
- Context: Logging uses LogTape ad-hoc in `@kwiva/core`. evlog provides structured, leveled event logging with pluggable transports, correlation IDs, and first-class Bun integration.
- Decision: Replace LogTape with evlog as the logging engine. `@kwiva/core` owns the integration; `@orpc/evlog` provides the oRPC handler plugin for request tracing.
- Consequences: All framework logging goes through `@kwiva/core`'s `logger`. Correlation IDs for request tracing; evlog AsyncLocalStorage verified on edge runtimes (fallback: context-based logging).

**Parallel:** Yes (with M02–M05, M07)

---

### M07 — Write ADR-0031 + ADR-0032

**Files:** Create `docs/framework/adr/0031-model-ir-amendment.md`, `docs/framework/adr/0032-kwiva-vite-toolchain.md`

**ADR-0031 (IR-freeze amendment):**
- The Model IR is frozen additive-only (hard rule). Removing it requires an amendment. Amends the contract: MikroORM entities become the source of truth; validation/schema typing continues via Valibot + Standard Schema (ADR-0029).

**ADR-0032 (@kwiva/vite toolchain):**
- Vite is the dev/build/SSR toolchain, wrapped by a new `@kwiva/vite` package (dev SSR middleware, client/server build, optional `src/pages/` scan → route tree, prod server-entry generator). No API file-based route generation — API routers come from `defineX` composition.

**Parallel:** Yes (with M02–M06)

---

### M08 — Rewrite @kwiva/schema

**Files:** Modify `packages/schema/src/*`

**What changes:**
- Remove: Field DSL (`fields.ts`), Relation DSL (`relations.ts`), Model IR contract (`ir.ts`: `IR_VERSION`, `ModelIR`), `makeFieldApi`, `makeRelationApi`, `makeValidationChain`
- Keep: Valibot re-exports and Standard Schema support (now the contract-schema foundation)
- Repurpose: the package becomes "contract schemas + std-schema typing", consumed by oRPC procedures and `definePage.validateSearch`

**What stays:**
- `valibot` and `@standard-schema/spec` dependencies
- Package as a leaf (zero `@kwiva/*` deps)

**Depends on:** M02–M07 (ADRs finalized, incl. ADR-0031 IR amendment)

**Risk:** High — breaks the frozen IR contract; every downstream consumer must update.

## Phase 2: Data Layer

### M09 — defineModel v2 (MikroORM entity)

**Files:** Rewrite `packages/data/src/drizzle-adapter.ts` → `mikro-orm-adapter.ts`; rewrite `packages/data/src/define-model.ts`

**Key decisions:**
- `defineModel(name, fields, options)` compiles the Kwiva field DSL onto a MikroORM entity (`defineEntity` + `p`), registers it, and returns a typed wrapper
- Entity metadata replaces Model IR; `Row` type inferred from the entity schema
- Query builder wraps MikroORM `EntityManager`/`QueryBuilder`; request-scoped `EntityManager` via `fork()`
- `models()` returns registered entity definitions; `syncModels()` uses the MikroORM schema generator

**Interfaces:**
- `defineModel(name, definition)` → MikroORM entity class/schema + Kwiva wrapper
- `models()` → registered entities
- `syncModels()` → schema generator diff/SQL

**Depends on:** M08

---

### M10 — defineMigration + Migrations Engine

**Files:** Rewrite `packages/data/src/migrate.ts`

**Key decisions:**
- `defineMigration(name, options, up/down)` — new ADR-0019 factory wrapping MikroORM's migration format
- Schema diff via MikroORM `SchemaGenerator`; runner via MikroORM CLI/runtime

**Depends on:** M09

---

### M11 — defineSeeder over MikroORM

**Files:** Rewrite `packages/data/src/seed.ts`

**Key decisions:**
- `defineSeeder` now runs against the MikroORM `EntityManager` (`@mikro-orm/seeder`)
- Keep the existing `make(n).create()` factory ergonomics on top

**Depends on:** M09 · **Parallel with M10**

## Phase 3: API Runtime — redefine @kwiva/http on oRPC

### M12 — defineProcedure + retire compose/rou3

**Files:** Create `packages/http/src/procedure.ts`; retire/replace `packages/http/src/compose.ts` pipeline internals

**Key decisions:**
- `defineProcedure({ input?, output?, middleware?, meta?, handler })` → an oRPC procedure (Valibot std-schema; middleware compose)
- Routing/validation now runs through `@orpc/server`; rou3 and the custom `RouteManifest` lifecycle are removed from the hot path
- The owned `RequestContext` (params/query/body/headers/cookies/requestId/waitUntil) is ported onto the oRPC `context` object so call-site ergonomics survive

**Depends on:** M08

---

### M13 — defineController v2 (oRPC router namespace)

**Files:** Rewrite `packages/http/src/controller/define-controller.ts`

**Key decisions:**
- A controller composes `defineProcedure`s into an oRPC router namespace (name/prefix, middleware, macros)
- `c.get`/`c.post`/… builder surface is re-implemented on top of `defineProcedure` + oRPC path suffix mapping
- Returns an oRPC router object consumed by `defineApp`

**Depends on:** M12

---

### M14 — defineMiddleware v2 + defineMacro v2

**Files:** Rewrite `packages/http/src/middleware/define-middleware.ts`, `packages/http/src/controller/macro.ts`

**Key decisions:**
- `defineMiddleware(name, hooks)` → oRPC middleware; owned lifecycle stages (onRequest/onBeforeHandle/onAfterHandle/onResponse/onError) map onto oRPC middleware execution
- `defineMacro` → route-option macros expand to middleware/procedures at router build (`auth: true`, tenancy, caching, cors flags)

**Depends on:** M12 · **Parallel with M13**

---

### M15 — defineApp v2 — dispatcher + Bun.serve boot

**Files:** Rewrite `packages/http/src/define-app.ts`, `packages/http/src/boot.ts`

**Key decisions:**
- `defineApp(options)` keeps models/controllers/auth/ssr/providers slots
- `compose()` returns a `ComposedApp` fetch dispatcher: oRPC prefix → OpenAPI → auth → static → SSR catch-all (see `engine-migration.md` recipe); retains `stop()` + `webSockets`
- `boot()` runs `Bun.serve({ fetch, websocket })`; Bun-native WebSocket upgrade
- Keep `ssr` + `auth` slots (web-standard handlers) — no Hono

**Depends on:** M12

---

### M16 — Security + Cache as oRPC plugins

**Files:** Rewrite `packages/http/src/security.ts`, `packages/http/src/cache.ts`

**Key decisions:**
- CORS → oRPC middleware/plugin (reuse owned `corsHeaders`/`corsPreflight` logic)
- Rate limiting → `@orpc/ratelimit` (+ `@orpc/bun` Redis limiter)
- ETag/not-modified + response cache → oRPC middleware wrapping owned `cache.ts` logic
- Keep the same public exports so existing call-site ergonomics survive

**Depends on:** M12

---

### M17 — OpenAPI from oRPC + error/context port

**Files:** Rewrite `packages/http/src/openapi.ts`, `packages/http/src/error.ts`, `packages/http/src/context.ts`

**Key decisions:**
- OpenAPI generated from oRPC routers/contracts via `@orpc/openapi` + `@orpc/valibot`; Scalar UI served from a dispatcher route
- Error taxonomy (`error()`, `HttpError`, status mapping) maps onto oRPC `ORPCError`; `RequestContext` ported per M12
- Remove `toEngineRouteRules`/route-rule engine mapping (no Nitro route rules)

**Depends on:** M12 · **Parallel with M13**

---

### M18 — WebSocket (Bun native) + SSE + Streaming

**Files:** Rewrite `packages/http/src/ws.ts`, `packages/http/src/stream.ts`

**Key decisions:**
- `defineWebSocket` runs on Bun native WebSocket (`Bun.serve` `websocket` config), replacing crossws
- SSE/stream/ndjson helpers stay, re-backed by oRPC reachable-stream + `@orpc/react` utilities where applicable
- oRPC SSE/live/streamed procedures (`@orpc/publisher` for live) exposed through the dispatcher

**Depends on:** M15

## Phase 4: Client + React

### M19 — defineClient (isomorphic)

**Files:** Rename/rewrite `packages/client/src/create-client.ts` → `packages/client/src/define-client.ts`

**Key decisions:**
- `defineClient` replaces `createClient` (ADR-0019) — see recipe in `engine-migration.md`
- SSR/in-process: `createRouterClient(router)` — no network hop; browser: `RPCLink({ url: '/rpc' })`
- Drop model-structural client; types flow from oRPC routers/contracts

**Depends on:** M13

---

### M20 — oRPC TanStack Query utils + react data hooks

**Files:** Modify `packages/react/src/hooks.ts`, `packages/react/src/query.ts`

**Key decisions:**
- `useQuery(orpc.X.queryOptions(...))`, `useMutation(...)`, `useInfiniteQuery(...)` via `@orpc/tanstack-query`
- `useResource`/`useList`/`useMutation` re-backed by oRPC TanStack Query utils
- Remove raw `@tanstack/react-query` usage from app-facing hooks where oRPC covers it

**Depends on:** M19

---

### M21 — definePage loader context + SSR wiring

**Files:** Modify `packages/react/src/define-page.ts`, `packages/react/src/ssr-handler.ts`

**Key decisions:**
- Loaders receive `ctx.client` (the `defineClient`) for typed procedure calls during SSR
- `createSsrHandler` retains streaming `renderToReadableStream` + dehydrated state; aligns with TanStack Router SSR guidance
- `definePage.validateSearch` uses Valibot std-schema (ADR-0029)

**Depends on:** M20

## Phase 5: Vite + SSR Pages

### M22 — @kwiva/vite package

**Files:** Create `packages/vite/src/*`, `packages/vite/package.json`, `packages/vite/moon.yml`

**Key decisions:**
- Vite plugin (`defineVitePlugin` + `make:` entry generator) providing: dev SSR middleware (Vite middleware-mode), client + server production build, prod `Bun.serve` server-entry generator (SSR + static + dispatcher wiring)
- No API route scanning — API routing is `defineX` composition
- Engine imports (`vite`, `@vitejs/plugin-react`) confined to `@kwiva/vite` (no-engine-imports gate)

**Depends on:** M15, M21

---

### M23 — Optional src/pages scan → route tree

**Files:** `packages/vite/src/pages.ts`

**Key decisions:**
- Build-time scan of `pages/` (convention) generating the route-tree module; each file authored via `definePage`
- Mirrors the existing `createKwivaRouter(specs)` shape — this is the optional file-based page route (API stays defineX-composed)
- Also provides the file for `defineApp`'s ssr slot

**Depends on:** M22

---

### M24 — SSR hydration + streaming integration

**Files:** `packages/vite/src/ssr.ts`, `packages/vite/src/prod.ts`

**Key decisions:**
- Wire `createSsrHandler` + `RouterProvider` hydration + `defineClient` into the generated server entry
- Streaming SSR (Suspense) + dehydrated state script; client hydration via the existing state transfer

**Depends on:** M22 · **Parallel with M23**

## Phase 6: Supporting Engines

### M25 — defineAuth v2

**Files:** Modify `packages/auth/src/*`

**Key decisions:**
- Better Auth mounts as a web-standard handler in `defineApp`'s auth slot (no Hono middleware)
- Session resolved per-request via request headers (oRPC RequestHeaders plugin) and lazy batching
- `defineAuth` returns the `{ handler, basePath, getSession }` contribution (`AuthContribution`) unchanged

**Depends on:** M15

---

### M26 — evlog integration in @kwiva/core

**Files:** Modify `packages/core/src/logger.ts`, `packages/core/src/index.ts`

**Key decisions:**
- Replace LogTape setup with evlog init; `logger` export backed by evlog (structured, leveled, correlated)
- `@orpc/evlog` EvlogHandlerPlugin wired into the oRPC handler for request tracing
- All downstream packages keep importing `logger` from `@kwiva/core` (no call-site churn)
- Verify AsyncLocalStorage on edge runtimes; fallback to context-based logging

**Depends on:** M06, M12

---

### M27 — defineService + defineJob + defineEvent

**Files:** Rewrite `packages/services/src/*`, `packages/queue/src/*`, `packages/events/src/*`

**Key decisions:**
- `defineService(name, { deps?, methods })` — service container entries over the new stack
- `defineJob(name, options, handler)` — pgBoss wrapper (dev) + cloud adapter interface (prod)
- `defineEvent` + emitter — `@orpc/publisher` (in-memory dev, Redis/BunRedis prod)

**Depends on:** M15

---

### M28 — definePolicy/Gate + defineMcpTool + defineStudioScreen

**Files:** Rewrite `packages/core/src/*` (policies), `packages/mcp/src/*`, `packages/studio/src/*`

**Key decisions:**
- Fill ADR-0019 catalog gaps with `definePolicy`/`defineGate`, `defineMcpTool`, `defineStudioScreen` (+ `make:` generators)
- MCP tools surface oRPC procedures; studio screens consume UI components + definePage

**Depends on:** M15

---

### M29 — CLI generators + defineConfig domains

**Files:** Modify `packages/cli/src/templates.ts`, `commands/make.ts`, `packages/config/src/define-config.ts`

**Key decisions:**
- `make:procedure`/`make:controller` → oRPC + `defineProcedure`/`defineController` patterns
- `make:model` → MikroORM entity via `defineModel`; `make:page` unchanged (definePage)
- `make:client` → `defineClient` wiring; `make:vite` → `@kwiva/vite` entry
- `defineConfig` gains `vite` and `server` domains

**Depends on:** M09, M13, M19

---

### M30 — @kwiva/files + @kwiva/email + UI Phosphor

**Files:** Create `packages/files/src/*`, `packages/email/src/*`; modify `packages/ui/src/index.ts`, `packages/ui/package.json`

**Key decisions:**
- `@kwiva/files` wraps FilesSDK (local/S3/R2): `defineStorage`, `upload/download/presign/delete`
- `@kwiva/email` wraps jsx-email: `defineEmailTemplate`, `sendEmail`, transport config
- `@kwiva/ui` adds Phosphor Icons (`<Icon name="ArrowRight" />` + named icon exports)

**Depends on:** M15

## Phase 7: Integration + Example + Testing

### M31 — Rewrite Example App

**Files:** Rewrite `examples/01-todo-app/src/*`

**Key decisions:**
- `app.ts` uses `defineApp()` → dispatcher + `Bun.serve` boot
- `models/todos.ts` uses `defineModel` over MikroORM entity
- `controllers/todos.ts` uses `defineController` over `defineProcedure` (oRPC)
- `pages/index.tsx` uses `definePage` + oRPC TanStack Query hooks; optional `src/pages/` via `@kwiva/vite`
- Loaders call procedures through `defineClient` (in-process on SSR)

**Depends on:** M09, M13, M19, M25

---

### M32 — Update @kwiva/testing

**Files:** Rewrite `packages/testing/src/*`

**Key decisions:**
- `withApp()` boots the oRPC dispatcher in-process
- `defineFactory` wraps MikroORM entity + EntityManager
- Test client asserts against the dispatcher (web-standards `Request`/`Response`);
  mock helpers for oRPC contracts; evlog test transport for log assertions

**Depends on:** M09, M15, M19

---

### M33 — Update ADRs + Gates + AGENTS.md

**Files:** Modify ADRs 0002/0003/0016; modify `.opencode/plans/engine-migration-gates.md`; modify `AGENTS.md`

**Key decisions:**
- ADR-0002/0003: status → Superseded (by ADR-0026/0028 as relevant)
- ADR-0016: engines table updated (add oRPC, MikroORM, evlog, Vite; remove Nitro, Drizzle, LogTape)
- Gates file re-run against the final stack; AGENTS.md engine list + hard rules updated; `ENGINE_OWNERS` map in `no-engine-imports.test.ts`

**Depends on:** All prior phases

---

### M34 — Full Test Suite Rewrite

**Files:** All `*.test.ts` files across all packages

**Key decisions:**
- All tests use the new engine APIs (oRPC dispatcher, MikroORM, evlog, `defineClient`)
- `test/functionality/no-engine-imports.test.ts` — update `ENGINE_OWNERS` map (oRPC→http, mikro-orm→data, vite→vite pkg, bun)
- `test/functionality/graph.test.ts` — update for new deps
- Per-package tests rewritten for oRPC/MikroORM/evlog/Vite

**Depends on:** All prior phases

## Phase 8: Documentation + Cleanup

### M35 — Update Documentation

**Files:** All `docs/framework/*` files

**Key decisions:**
- Architecture overview, feature catalog, HTTP/API docs (oRPC dispatch), data docs (MikroORM), logging docs (evlog), tooling docs (Vite)
- Replace all Nitro/Drizzle/LogTape/Hono references

**Depends on:** M34

---

### M36 — Remove Old Engine Dependencies

**Files:** All affected `package.json` files

**Key decisions:**
- Remove nitropack, h3, rou3, unstorage, crossws
- Remove drizzle-orm, drizzle-kit, drizzle-seed
- Remove LogTape direct dependencies (evlog replaces it)
- Confirm no `hono`/`@hono/*` anywhere; run `bun install` to update lockfile

**Depends on:** M34

---

### M37 — Integration Smoke Tests + E2E

**Files:** `examples/01-todo-app/tests/`, smoke scripts

**Key decisions:**
- Full end-to-end: app boots (Bun.serve), oRPC procedures serve, SSR pages render, data persists via MikroORM
- Type safety verified: procedure/contract → `defineClient` → hooks
- Streaming/SSE + WebSocket verified; evlog structured output verified
- Vite dev-mode SSR + prod build both run the example app
- Supporting engines verified: files, queue, email, icons

**Depends on:** M36