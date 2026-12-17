# 05 — Package architecture and engine seams

**Spec baseline:** [`docs/framework/06-package-map.md`](../../docs/framework/06-package-map.md),
[`docs/framework/05-responsibility-matrix.md`](../../docs/framework/05-responsibility-matrix.md),
[`docs/engineering-coding-standard.md`](../../docs/engineering-coding-standard.md)

## Dependency graph (runtime `@kwivajs/*` edges)

```
core                         (zero @kwivajs/* deps)
 ├─ data        → core
 ├─ http        → core, data, events
 ├─ events      → core
 ├─ auth        → core, http
 ├─ jobs        → core              (+ jobs-pg-boss → jobs)
 ├─ mail        → core              (+ mail-smtp/mail-resend → mail)
 ├─ storage     → core
 ├─ search      → core, data
 ├─ mcp         → core, data, http, auth
 ├─ client      → core, http
 ├─ ui          → core, http
 ├─ testing     → all of the above  (test harness; nothing depends on it except cli)
 └─ cli         → all of the above  (nothing may depend on cli)
```

The graph is acyclic and gate-enforced (`test/functionality/graph.test.ts:108-127`).
`testing` and `cli` are sinks by design — a good boundary that should be preserved.

## Package inventory

| Package            | Version | Responsibility                                                    | Wrapped engine                                     | Strength                                                   | Weakness                                                                                                                                       |
| ------------------ | ------- | ----------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `@kwivajs/core`    | 0.2.0   | App/kernel/config/context/errors/logger/cache/KV/Standard Schema  | evlog, Keyv                                        | Zero internal deps; frozen cross-cutting types             | `AppContext.services` is an untyped bag; ambient ALS for service access; root barrel is server-only, browser-safe subpaths needed (ADR-012.12) |
| `@kwivajs/data`    | 0.2.0   | Model IR, query builder/compiler, transactions, migrations, FTS   | Kysely, PGLite, Bun.SQL                            | Single SQL compiler; frozen additive IR; rich relations    | Module-level `ambient` DB (`dialect/kysely.ts:83-114`); compiler/grammar complexity; migrations actively changing in R4                        |
| `@kwivajs/http`    | 0.2.0   | Routing, controller, middleware, pipeline, WS, SSE, OpenAPI       | Elysia 2.0.0-beta.30, valibot                      | Complete request lifecycle; error contract; staged headers | Engine is beta; Elysia compiled path bypassed (`mount.ts:93-95`); heavy per-request ctx                                                        |
| `@kwivajs/auth`    | 0.2.0   | Sessions, cookies, policies/gates, identity flows                 | — (Bun crypto)                                     | Comprehensive; config-selected provider                    | `auth` adapter at 0.0.1                                                                                                                        |
| `@kwivajs/jobs`    | 0.2.0   | Jobs, queues, scheduler, batch/chain, outbox                      | croner                                             | Real durable contract; test seam                           | pg-boss driver at 0.0.1; `queue:work` command returns immediately (R-10)                                                                       |
| `@kwivajs/events`  | 0.2.0   | Events, listeners, subscribers, bus, outbox bridge                | —                                                  | ADR-0132 bus + deferred dispatch                           | In-flight R4 changes; mount seam depends on host                                                                                               |
| `@kwivajs/mail`    | 0.2.0   | Mail definition, templates, transports                            | marked                                             | Clean transport seam                                       | SMTP/Resend adapters at 0.0.1                                                                                                                  |
| `@kwivajs/client`  | 0.2.0   | Eden-based typed client + TanStack hooks                          | @elysiajs/eden, @tanstack/*                        | End-to-end types; hooks for reads/mutations/uploads        | Browser bundle must avoid server core (ADR-012.12)                                                                                             |
| `@kwivajs/ui`      | 0.2.0   | Pages, layouts, navigation, SSR, islands                          | react (peer)                                       | Streaming SSR, hydration, SEO                              | Large navigation/render domains; layout resolution duplicated historically (now single home)                                                   |
| `@kwivajs/cli`     | 0.3.0   | `kwiva` binary, commands, generators, dev/build server            | clack, cli-table3, yoctocolors, change-case, leven | 6.1k LOC, ~30 tests, real supervisor                       | **Published `files`/`bin` mismatch**; scaffold not runnable; generated test tautology                                                          |
| `@kwivajs/testing` | 0.1.0   | `withApp`, `createTestClient`, `bootAppFromRoot`                  | —                                                  | Shared boot seam with CLI; in-process, no port             | Nested `withApp` throws; no verb helpers; DB isolation delegated                                                                               |
| `@kwivajs/storage` | 0.1.0   | Disk abstraction, presigned URLs                                  | files-sdk v3                                       | Sealed adapter                                             | Early version                                                                                                                                  |
| `@kwivajs/search`  | 0.1.0   | FTS/vector/hybrid search declarations                             | — (Postgres FTS in data)                           | Additive model IR search block                             | FTS implementation lives in `data` by design (ADR-0020) — package purpose is thin                                                              |
| `@kwivajs/mcp`     | 0.1.0   | MCP tools, stdio server                                           | @modelcontextprotocol/server v2                    | Sealed; `defineMcpTool` + config                           | Early version                                                                                                                                  |
| Adapters           | 0.0.1   | `auth`, `mail-smtp`, `mail-resend`, `store-redis`, `jobs-pg-boss` | respective engines                                 | Config-selected, not app-facing factories                  | Pre-1.0 maturity; must not become `defineX` exports (`definex-surface.test.ts:35-42`)                                                          |

## Structural observations

**Strengths**

- Engine seals are explicit and mechanically enforced; one adapter per engine
  (coding standard rule 4). `dialect/kysely.ts:116-131` funnels Kysely re-exports
  internally and never exposes them from the package index — rule 3 done right.
- One boot seam (`testing/src/boot/boot-app-root.ts`) is shared by CLI dev and
  tests; config sections have a single home
  (`testing/src/boot/config-sections.ts:25-61`).
- Deduplication register in `docs/r1-r2-r3.md:185-208` names single homes for
  17 previously duplicated concepts (`toDriver`, `paramsOf`, `escapeHtml`,
  `isRecord`, route dispatch, …). This is a mature codebase, not a prototype.

**Weaknesses / risks**

1. `search` is a thin declaration package whose implementation lives in `data`.
   Either make its responsibility explicit in docs or fold it into `data` — do
   not leave two packages for one concept (R-15 / doc reconciliation).
2. Five adapter packages at `0.0.1` are required for "batteries included" but
   are not at v1 maturity. Either promote the ones v1 depends on or document
   them explicitly as optional/integration-preview.
3. `cli` depends on all 13 packages (and self-imports per recon). That is
   legitimate for a toolchain sink, but it means CLI packaging defects affect
   the entire adoption path (R-02).
4. `@kwivajs/core`'s root barrel re-exports filesystem helpers and
   `node:async_hooks`; browser code must use `@kwivajs/core/guards` and
   `@kwivajs/core/html` (ADR decision 12.12). This is a footgun that types alone
   will not catch — a lint/deep-import gate should enforce it.

## Package-boundary recommendations

- R-01 (P0): resolve Elysia beta pin before v1.
- R-03 (P0): remove module-level DB ambient state in favour of explicit app-owned
  database handles; keep `configureDatabase` as a compatibility shim only if
  needed.
- R-05 (P0): add a cross-package deep-import gate for browser-safe core subpaths.
- R-12 (P2): freeze the v1 ORM scope; do not widen package responsibilities.
- R-15 (P3): defer M12 `panel`/`ui-kit` packages entirely.

See [19-v1-feature-recommendations.md](19-v1-feature-recommendations.md).
