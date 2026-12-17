# @kwivajs/audit

Audit trail for Kwiva: one append-only event sink shared by the framework and
Panel, with redaction, hash chaining, retention pruning and a tenant-scoped
query API.

## What it owns

- `audit({ action, subject, changes, actor? })` and the `AuditEvent` contract.
- The audit store seam and its database-backed implementation.
- Redaction of configured keys before anything is stored.
- Hash chaining and verification.
- Retention pruning and the Panel export hook.

## Usage

```ts
import { audit } from "@kwivajs/audit";

await audit({
  action: "invoice.paid",
  subject: { type: "Invoice", id: invoice.id },
  changes: { status: ["open", "paid"] },
});
```

Panel consumes this sink; it does not keep a second audit table.
