---
title: ADR-0074 — Security model
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel, @kwivajs/auth, @kwivajs/data, @kwivajs/http
---

# ADR-0074 — Security model

## Context

A back office exposes tenant data and dangerous operations. Hiding a button is
cosmetic, and model REST permissions alone do not cover Panel-level actions such
as export, import, attach or impersonation. Auto-REST also returns every column
and accepts every assignable column, so field-level abilities need an explicit
server-side seam.

## Decision

D1 — Shell guard: `can(config.auth.ability)` on every page and RPC call; each
`definePanel` has its own ability.

D2 — Resource abilities (`view`, `create`, `update`, `delete`, `restore`,
`forceDelete`, `export`, `import`, `audit`, `attach`, `detach`, `reorder`) map to
REST actions and model permissions (§8.1); Panel never weakens the model
permission. When a model declares none, the resource ability is the only gate and
the policy still runs. Action abilities are checked at enqueue and again at
execution. Lens and metric inputs are whitelisted and typed; no string SQL.

D3 — Field abilities are enforced server-side through the REST field-policy
seam: `RestAccess.fieldPolicy?: { can(action: "read" | "write", field: string):
boolean }`, applied to row serialization and body sanitization. Absent means
unchanged behavior; hidden fields are not trusted on submit.

D4 — Tenant scope: the server injects `filter.<tenantField>=currentTenant()` and
client overrides are ignored. Bypass requires `panel.tenant.bypass`, shows a
banner and writes an audit event.

D5 — Policy scoping: `resource.scope(query, ctx)` is a real query predicate and
`resource.authorizeRow(row, ctx)` is the fallback. When a page can only filter
after fetching, meta carries `limited: true`. A policy with no scope is never
silently treated as a full-data grant.

D6 — Soft delete: trash needs `viewTrashed`, restore needs `restore`, purge needs
`forceDelete`. Relation abilities are related-model view plus attach/detach.
Conditional fields are evaluated server-side. Imports validate schema, types,
abilities, tenant and row limits. Exports redact guarded and configured fields,
prefix formula-leading cells (`=`, `+`, `-`, `@`), and issue signed downloads.
Comments and rich text render as escaped text or sanitized Markdown; no raw HTML
field exists in V1.

D7 — Audit: create, update, delete, restore, purge, action, import, export,
tenant bypass, impersonation and share. Diffs are redacted before write; rows are
append-only with optional hash chaining; retention pruning is queued; user export
and deletion cover Panel's user-scoped rows.

D8 — Impersonation is opt-in, audited, short-lived and bannered; it uses the
Better Auth admin plugin when that plugin exposes the flow, otherwise it is
deferred to V1.x.

D9 — CSRF uses `csrf()` middleware from `@kwivajs/http`; no separate token ships in
the bundle. Panel calls no provider management API, and rate limits guard search,
export, import, action and metric endpoints.

D10 — Shares are signed, expiring, revocable and read-only by default. They carry
a share id, an ability ceiling and a token hash; the raw token is never stored,
every open is audited, and attachments use short-TTL signed storage URLs.

## Consequences

Positive:

- Server authority for every rendered unit; UI hiding is only cosmetic.
- Defense in depth across model permissions, abilities, policies and tenant
  injection, with an auditable trail.

Trade-offs:

- Many abilities and enforcement points, so the security matrix must be tested
  exhaustively (V-06–V-09, V-25).
- The field-policy seam widens `RestAccess` and must stay optional.
- Policy scopes must be authored, or pages degrade to `limited: true`.

## Alternatives considered

- **Client-side hiding only.** Rejected: it is not authorization.
- **A separate Panel auth stack.** Rejected: Panel uses the app's session and
  `@kwivajs/auth` (ADR-0141).
- **Model permissions only.** Rejected: they do not describe export, import,
  attach or impersonation.
- **Storing raw share tokens.** Rejected: a database leak would grant access.

## References

- [panel.md §8 Security model](../../features/panel.md#8-security-model) with subsections [§8.1](../../features/panel.md#81-ability-mapping)–[§8.5](../../features/panel.md#85-data-lifecycle-and-audit-integrity)
- [ADR-0141](ADR-0141-better-auth-sole-engine.md), [ADR-0007](ADR-0007-definecontroller-signatures.md), [ADR-0011](ADR-0011-elysia-http-engine.md)
- Gates: `engine-imports.test.ts`, `browser-imports.test.ts`
- Verification: V-06, V-07, V-08, V-09, V-12, V-14, V-25, V-29
