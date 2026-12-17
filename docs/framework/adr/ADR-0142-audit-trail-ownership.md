---
title: ADR-0142 — Audit trail ownership and integrity
status: Accepted
date: 2026-12-15
scope: @kwivajs/audit, @kwivajs/panel, @kwivajs/data
---

# ADR-0142 — Audit trail ownership and integrity

## Context

`@kwivajs/audit` exists as a package skeleton while the only working audit path
lives inside `@kwivajs/panel`: a Panel-internal `AuditSink`, a Panel-local
`redactValue`, and a `panel_audit_events` collection with retention pruning.
The Panel audit UI therefore consumes a sink that no other package can use, and
a framework-level audit trail would have to duplicate the table, the redaction
rules or both. `ModelOptions.audit` already means something else (injecting
`createdBy`/`updatedBy` columns), so naming a trail option `audit` would be
ambiguous.

The parity plan (PAR-010 / W2-05) requires one audit trail with retention,
redaction, a query API and a model preset, shared by the framework and Panel.

## Decision

### D1 — `@kwivajs/audit` owns the audit domain; Panel is a consumer

`@kwivajs/audit` owns the event contract (`AuditEvent`, `AuditInput`,
`AuditSubject`), redaction, diffing, hash chaining, the query API, retention
pruning and the model preset. `@kwivajs/panel` depends on it and re-exports only
the UI-facing types; Panel keeps no sink implementation, no redaction copy and
no audit table of its own.

### D2 — Exactly one audit table

`auditModel()` in `@kwivajs/audit` defines the single table, `audit_events`
(columns: tenant/actor/action/subject/changes/request metadata/`at`/`seq`/
`prevHash`/`hash`, plus timestamps). Panel's `panel_audit_events` model is
removed. Panel still mounts the audit units (`auditUnits()`) through
`panelInternalUnits` because the shared boot seam does not yet mount the
`audit` section independently; that is a wiring detail, not a second owner.
Moving the mount into framework boot is a follow-up and does not change this
decision.

### D3 — Actor, tenant and request capture

`record()` resolves identity from ambient scopes, with explicit input winning:

- actor: `input.actor` → execution metadata actor → `currentAuth().user.id` →
  `"system"`;
- tenant: `input.tenantId` → `currentTenant().tenantId`;
- request id: execution metadata → `x-request-id` header;
- IP and user-agent only when `includeIp` / `includeUserAgent` are enabled,
  read from the ambient request (`x-forwarded-for` first hop, `x-real-ip`).

Ambient metadata is context, never authority: consumers still authorize.

### D4 — Redaction before hashing

`redactKeys` (default `password`, `token`, `secret`) are matched
case-insensitively at any depth of `changes` and replaced with `[REDACTED]`
before the event is hashed and stored. A matched field is replaced wholesale.
Secrets therefore never enter the table or the chain.

### D5 — Hash chaining and verification

Each event commits to the previous event in its chain:
`hash = SHA-256(canonicalize(id, tenantId, actor, action, subject,
changes, requestId, ip, userAgent, at, prevHash))`, where `canonicalize` is
key-sorted JSON. Chains are partitioned per tenant (`""` is the global chain).
`seq` records append order inside a partition so same-millisecond events never
tie. `verifyAuditChain` recomputes every hash and validates the link graph:
a link must point at another event, at the configured anchor, or at genesis;
two children of one event (a fork) fail.

Limits are explicit: appends are serialized in-process, not across processes,
so concurrent writers can fork a chain (the verify step reports it). Bulk
query writes (`update()`/`delete()` on a builder) bypass lifecycle hooks and
are not audited. Editing `prevHash` of the oldest retained event is not
detectable without an anchor.

### D6 — Retention, pruning and export

`retentionDays` (default 365; `0` keeps forever) drives a queued prune job
(`audit.prune`). Pruning deletes old rows and returns one anchor per chain (the
newest pruned hash), because a pruned chain no longer starts at genesis;
verification after pruning takes the anchor. Export is the query API
(`query`/`exportAll`, filterable by actor/action/subject/time with limit and
cursor) rendered by Panel's existing export runner; no export engine lives in
the audit package.

### D7 — Model preset and the `audited` name

`ModelOptions.audit` keeps its existing meaning (createdBy/updatedBy columns).
The trail opt-in is `audited: true`. It is runtime metadata (not model IR):
`@kwivajs/data` forwards lifecycle events with the model identity, primary key,
and the pre-write snapshot for updates; `installModelAudit()` subscribes via
`onModelEvent` and records `${Model}.created|updated|deleted` with diffs.
Create records the new side, delete the old side, update both sides of changed
fields. `audit()` is the ambient helper that records one explicit event through
the initialized runtime (`initAudit`).

### D8 — Config section

The `audit` section is a plain config section validated by
`validateAuditConfig` in `@kwivajs/audit`:

```ts
audit: {
  enabled: true,
  store: "database",       // "database" | "memory"
  retentionDays: 365,      // 0 = keep forever
  redactKeys: ["password", "token", "secret"],
  includeIp: false,
  includeUserAgent: false,
}
```

Panel maps its existing `audit.enabled`, `audit.redact` and
`retention.auditDays` into this section; `PanelBootOptions.audit` may override.
Wiring the section into the shared boot seam is left to the orchestrator (the
snippet is reported with this task).

## Consequences

- One audit table, one redaction path, one hash chain; Panel's audit UI, RPC,
  ops screen and retention all read/write the shared log.
- `@kwivajs/panel` no longer exports `AuditSink`/`createAuditSink`; consumers use
  `AuditLog` from `@kwivajs/audit`.
- `@kwivajs/data` gains the additive `audited` option and richer model-event
  metadata; the model IR is unchanged (the option is runtime-only).
- Existing `panel_audit_events` data is not migrated (greenfield table rename
  to `audit_events`); the migration guide must mention it.
- Chain verification is per-chain and anchor-aware; exports should be taken
  before pruning when the anchors must be retained.
