// Deprecated Panel audit aliases (ADR-0142).
//
// The audit trail moved to `@kwiva/audit`. These symbols keep the pre-move
// Panel barrel additive for one release; they delegate to the shared log and
// carry no Panel-owned storage.

import { createAuditLog, createMemoryAuditStore } from "@kwiva/audit";
import type { AuditLog } from "@kwiva/audit";

/** @deprecated Use `AuditLog` from `@kwiva/audit` (ADR-0142). */
export type AuditSink = AuditLog;

/** @deprecated Use `createAuditLog` from `@kwiva/audit` (ADR-0142). */
export function createAuditSink(keys?: readonly string[]): AuditLog {
  return createAuditLog({
    store: createMemoryAuditStore(),
    ...(keys === undefined ? {} : { config: { redactKeys: [...keys] } }),
  });
}
