// Deprecated Panel audit aliases (ADR-0142).
//
// The audit trail moved to `@kwivajs/audit`. These symbols keep the pre-move
// Panel barrel additive for one release; they delegate to the shared log and
// carry no Panel-owned storage.

import { createAuditLog, createMemoryAuditStore } from "@kwivajs/audit";
import type { AuditLog } from "@kwivajs/audit";

/** @deprecated Use `AuditLog` from `@kwivajs/audit` (ADR-0142). */
export type AuditSink = AuditLog;

/** @deprecated Use `createAuditLog` from `@kwivajs/audit` (ADR-0142). */
export function createAuditSink(keys?: readonly string[]): AuditLog {
  return createAuditLog({
    store: createMemoryAuditStore(),
    ...(keys === undefined ? {} : { config: { redactKeys: [...keys] } }),
  });
}
