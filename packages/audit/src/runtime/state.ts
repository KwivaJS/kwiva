// Process-local audit runtime handle. Split from `runtime.ts` so the model
// preset can resolve the active log without an import cycle.

import type { AuditConfig } from "../config";
import type { AuditLog } from "../log";

export interface AuditRuntime {
  readonly log: AuditLog;
  readonly config: AuditConfig;
}

let current: AuditRuntime | undefined;

export function setAuditRuntime(runtime: AuditRuntime | undefined): void {
  current = runtime;
}

export function getAuditRuntime(): AuditRuntime | undefined {
  return current;
}

export function getAuditLog(): AuditLog | undefined {
  return current?.log;
}

/** The active log or a clear boot error (never silently drop an event). */
export function requireAuditLog(): AuditLog {
  if (current === undefined) {
    throw new Error(
      "@kwivajs/audit is not initialized: call initAudit({ store }) at boot"
    );
  }
  return current.log;
}
