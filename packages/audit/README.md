# @kwivajs/audit

Audit trail for Kwiva: one append-only event sink shared by the framework and
the Panel, with redaction, hash chaining, retention pruning and a tenant-scoped
query API.

## Install

```bash
bun add @kwivajs/audit
```

## Quick start

```ts
import { audit } from "@kwivajs/audit";

await audit({
  action: "invoice.paid",
  subject: { type: "Invoice", id: invoice.id },
  changes: { status: ["open", "paid"] },
});
```

## What you get

- `audit({ action, subject, changes, actor? })` and the `AuditEvent` contract.
- The audit store seam and its database-backed implementation.
- Redaction of configured keys before anything is stored.
- Hash chaining and verification.
- Retention pruning and the Panel export hook.

## How it fits

`@kwivajs/audit` depends on `@kwivajs/core`, `@kwivajs/data` and
`@kwivajs/jobs` (for retention and export work). The Panel consumes this sink;
it does not keep a second audit table. `@kwivajs/testing` boots the sink for
in-process tests.

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- <https://kwiva.js.org>
- [Feature catalog](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivaaudit--audit-trail)
