// Boot-time audit runtime: create the log, publish it, install the model
// preset. Apps call this from their composition root; Panel calls it from
// `buildPanelContext` until the framework boot seam wires the section.

import type { AuditConfig } from "../config";
import type { AuditEvent, AuditInput } from "../event";
import { createAuditLog } from "../log";
import { installModelAudit } from "../preset";
import type { AuditRowStore } from "../store";
import {
  getAuditLog,
  getAuditRuntime,
  requireAuditLog,
  setAuditRuntime,
  type AuditRuntime,
} from "./state";

export interface InitAuditOptions {
  readonly store: AuditRowStore;
  readonly config?: AuditConfig | Partial<AuditConfig>;
  /** Subscribe the model preset (default true). */
  readonly installModelPreset?: boolean;
}

let unsubscribe: (() => void) | undefined;

/** Replace the process-wide audit runtime (idempotent, never stacks). */
export function initAudit(options: InitAuditOptions): AuditRuntime {
  resetAudit();
  const log = createAuditLog({
    store: options.store,
    ...(options.config !== undefined ? { config: options.config } : {}),
  });
  const runtime: AuditRuntime = { log, config: log.config };
  setAuditRuntime(runtime);
  if (options.installModelPreset !== false) {
    unsubscribe = installModelAudit({ log });
  }
  return runtime;
}

/** Append through the active runtime (throws when not initialized). */
export function audit(input: AuditInput): Promise<AuditEvent | undefined> {
  return requireAuditLog().record(input);
}

/** Run retention pruning through the active runtime (0 when uninitialized). */
export async function pruneAudit(): Promise<number> {
  const log = getAuditLog();
  if (log === undefined) return 0;
  const result = await log.prune();
  return result.removed;
}

/** Unsubscribe the preset and clear the runtime (tests, shutdown). */
export function resetAudit(): void {
  unsubscribe?.();
  unsubscribe = undefined;
  setAuditRuntime(undefined);
}

export { getAuditLog, getAuditRuntime, requireAuditLog, type AuditRuntime };
