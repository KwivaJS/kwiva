# Security analysis (current state)

> Evidence-based review of security-relevant code paths.

## 1. Verified defects

### S-1. Client IP can be spoofed even with `trustProxy` disabled (High)

`clientIpOf` honors `x-forwarded-for`/`x-real-ip` only when `trustProxy` is true,
unless there is no server object, in which case it always falls back to the headers
(`http/src/pipeline/context.ts:364-381`). The HTTP pipeline calls `buildCtx`
without the server object (`http/src/pipeline/before-handle.ts:187-197`), so
`ctx.ip` is header-derived regardless of configuration. Rate limiting and audit
logging that key on `ctx.ip` are spoofable. The unit test calls `clientIpOf`
directly and misses the wiring gap (`pipeline/context.test.ts:67-88`).

### S-2. REST query parser injects unvalidated field names as raw columns (High)

Filters and sorts pass model field names as raw strings; camelCase names become
quoted columns like `"publishedAt"` instead of `published_at`
(`data/src/rest/parse-rest-query.ts:77,105`; `data/src/query/naming.ts:54-67`).
This is not SQL injection (Kysely quotes identifiers), but it allows querying or
ordering by arbitrary column identifiers present in the schema, including columns
the model hides, and it breaks tenant/soft-delete semantics when combined with
unscoped counts.

### S-3. REST list metadata count is unscoped (Medium)

`meta.total` runs a fresh query ignoring filters, search, trashed and tenant scope
(`data/src/rest/routes.ts:215`), leaking the existence of rows outside the
caller's visible set.

### S-4. REST multi-value OR not grouped (Medium)

Equality filters for multiple values chain `orWhere` without grouping, so
`(existing AND a) OR b` widens results beyond the intended filter
(`parse-rest-query.ts:271-272`; folding in `query/grammars/pg.ts:49-70`).

### S-5. Storage key guard is inconsistent (Medium)

`assertWithinScope` is enforced only in `clear()`; `get/head/list` can return keys
outside the tenant root from a misbehaving provider (`storage/src/storage/disk.ts:118-126,230`;
guard exists at `storage/src/storage/scope.ts:56-65`).

### S-6. WebSocket pipeline skips authorization (Medium)

The upgrade path omits contract `authorize`, route `permission`, and model binding
present in the HTTP path (`http/src/websocket/upgrade.ts:92-107` vs
`http/src/pipeline/before-handle.ts:113-163`), and per-message payloads are never
validated (`websocket/connection.ts:219-224`).

### S-7. Panel boot writes into the application source tree (Medium)

A boot (including a test boot) generates page files under the app's `src/`
(`testing/src/boot/panel.ts:39`; `panel/src/build/pages.ts:27-57`). Generated code
in a source tree is both an integrity and a supply-chain concern.

### S-8. MCP tenant guard still forwards the tenant id (Low/Medium)

The guard compares `input.tenantId` but passes it to the handler
(`mcp/src/server/factory.ts:88-124`).

### S-9. Dev auth secret fallback (Low)

A development secret is generated/used when none is configured
(`auth/src/server/instance.ts:35-45`). Intentional, but must be impossible in production.

### S-10. Rate-limit state is process-global and unbounded (Low)

No eviction (`http/src/middleware/rate-limit.ts:26-42`); a shared-store backend is absent,
so limits do not hold across processes.

## 2. Structural concerns

- **Cookies and CSRF**: a double-submit CSRF middleware exists
  (`http/src/middleware/csrf.ts`) and Better Auth manages session cookies, but
  cookie flags (`secure`, `httpOnly`, `sameSite`) are not centrally enforced or
  tested by Kwua. The prior assessment flagged this; this analysis did not find a
  central policy in source. **Open question: verify every cookie issued passes
  through one hardened helper.**
- **Request limits**: `maxRequestBodySize`, `idleTimeout` are configurable
  (`http/src/server/options.ts`), but there are no documented production presets.
- **Error leakage**: the error contract includes fields/request id; stack traces
  must be dev-only. `toErrorResponse` does not currently include stacks
  (`pipeline/error-map.ts:22-54`), which is good, but there is no explicit
  environment switch.
- **Secrets**: config stores env var names, not secrets
  (`core/src/config/env.ts:16-41`) — a good design. `dd`/`dump` helpers exist
  (`core/src/helpers`) and must never run in production paths.
- **SQL**: query-building is parameterized through Kysely. Migrations and search
  helpers emit raw SQL with quoted identifiers and developer-supplied expressions
  by design (`data/src/migrations/ops/sql.ts:15-32`).
- **Prototype pollution**: `applyEnvOverrides` recursively assigns coerced values
  into config objects (`core/src/config/env.ts:63-81`). Whether a `__proto__`
  key can reach it was not verified.
- **Dependencies**: Elysia 2 is an RC (`http/package.json`), Better Auth 1.7.30,
  PGlite 0.6. No audit was run in this session.

## 3. Good practices present (Verified)

- Secrets by reference in config.
- Engine seals reduce third-party attack surface to owning packages.
- CSRF double-submit middleware, CORS middleware, rate-limit middleware exist.
- Standard Schema validation is applied to declared route sections.
- `assertSafeKey` exists for storage keys (`storage/src/storage/scope.ts`).
- Error normalization is centralized.

## 4. Priority

1. Fix S-1 (wire the server object or remove the header fallback).
2. Fix S-2/S-3/S-4 (REST parser correctness and scoping).
3. Enforce S-5 everywhere and S-6 in the WS path.
4. Establish a cookie policy and production server presets.
5. Run a dependency audit.
