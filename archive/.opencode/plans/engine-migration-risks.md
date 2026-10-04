# Engine Migration — Risks

## Engine risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| oRPC + Bun.serve: edge runtime gaps (AsyncLocalStorage, `WritableStream` timing) | Medium | High — broke prod HTTP | Protocol/timing corner cases caught by Bun.serve dispatcher tests + evlog AsyncLocalStorage check (M26) |
| MikroORM edge runtime `new Function`/`eval` restriction | Medium | High — broke deployed API | Pre-compiled functions (`npx mikro-orm compile`), `@mikro-orm/sql` Kysely dialects, zero `node:` imports in runtime core |
| oRPC middleware + owned `defineMiddleware` lifecycle mismatch (request/response stages) | Low | High — broke controller wiring | `defineMiddleware` maps only the supported stages; document unsupported hooks |
| Hono ecosystem lock-in avoided by design, but oRPC ecosystem is younger | Medium | Low | Core procedures primitives remain **pure TypeScript + Standard Schema**; oRPC is a thin transport/routing swap, not a hard dependency of business logic |
| Valibot/Standard Schema gap on advanced oRPC contract schemas (e.g. branded types, refinements) | Medium | Medium | Keep the wormhole escape hatch: `os.contract({ ... })` + drop to pure TypeScript/Promise types for the few unsupported cases |
| Two prepared-statement engines (MikroORM vs Vite) — not an issue (different layers) | n/a | n/a | n/a |

## Migration risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Model IR removal** violates a frozen additive-only contract (hard rule), high blast radius | High | High | ADR-0031 amendment written and approved **before** code change (M07 → M08). Keep Valibot + Standard Schema as the contract-schema foundation |
| Removing rou3 compose pipeline while keeping `@kwiva/http` in place → subtle request-lifecycle regressions | Medium | High | Protocol-level parity tests ported to the oRPC dispatcher; keep the same `RequestContext` shape so call sites compile unchanged |
| **`createClient` → `defineClient` rename** breaks every downstream consumer | High | Medium | Type-level compatibility preserved (isomorphic oRPC client is a superset); re-export both names during a transition, then drop `createClient` at M36 |
| oRPC client on browser vs department route — **batch requests / redirect handling** | Medium | Medium | `RPCLink` covers browser; `defineClient` keeps the `call` full-control escape hatch for edge cases |
| Old engines long-tail (Drizzle, LogTape, unstorage) lingering after the swap | Medium | Medium | Per-phase greps in gates file + final sweep at M36; no `hono` anywhere (explicit exclusion) |
| **Streaming/SSE throughput** (Tantor stream parsers vs CRLF) | Medium | Medium | SSE helpers re-backed by oRPC reachable-stream; keep the SSE regex/CRLF handling portable across Bun/edge |
| Vite dev/prod divergence (SSR middleware vs Bun.serve production static) | Medium | Medium | `@kwiva/vite` serves both; E2E smoke gates both modes (M37) |
| Patching the engine while `v1` clients are live — v1 client tests must stay green during Phase 4 | Medium | Medium | Keep `v1` { route, bounds } plumbing + server keys until client swap lands; only then sunset |

## Unknown risks

| Action | Justification |
|---|---|
| Verify oRPC supports deferred/lazy auth context correctly for `defineAuth` session loading under batch requests | Needs a spike; do it in M15 (defineApp) before v2 auth rewrite in M25 |
| Verify `@kwiva/vite` SSR middleware behavior against the existing `createSsrHandler` streaming path | Needs a spike; do it in M22, before finalizing M24 hydration |
| Confirm MikroORM migrations can be driven from the `@kwiva/data` migration engine (not just the CLI) | Needs microlocal test in M10 |

## Critical path

Plan+ADRs → Schema → Data → API runtime (oRPC) → Client → Vite/SSR → Integration → Cleanup
(see `engine-migration.md` for rationale)

## Rollback

If the migration fails at any point, the **previous state is two fully connected git commits (one per half-batch)**. Restore via:

```bash
git reset --hard <previous-good-commit>
```

No DB migrations are applied irreversibly; MikroORM migrations are additive, and the schema generator diff is reversible. Schema rolls back with the code.

**Rollback point (v1 functions):** `apps/realtime/` falls back to a long-poll/SSE client that never reconnects; `apps/websocket/` re-boots. Keep the `defineApp` dispatcher passing the same `RequestContext` contract so all call-site ergonomics validate against it.