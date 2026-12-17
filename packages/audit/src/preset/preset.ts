// Model preset (ADR-0142): turns `audited: true` lifecycle events into
// hash-chained audit records. The data option is `audited`, NOT `audit`:
// `audit` injects createdBy/updatedBy columns, `audited` emits trail events.

import { onModelEvent, type ModelEvent } from "@kwivajs/data";

import { diffValues, type AuditChanges } from "../event";
import type { AuditLog } from "../log";
import { getAuditLog } from "../runtime/state";

export type AuditVerb = "created" | "updated" | "deleted";

export interface AuditPresetOptions {
  /** Log to write to; defaults to the initialized runtime. */
  readonly log?: AuditLog;
  /** Fields never recorded (defaults to framework timestamps). */
  readonly ignoreFields?: readonly string[];
  /** Custom action name; defaults to `${model}.${verb}`. */
  readonly action?: (event: ModelEvent, verb: AuditVerb) => string;
}

const VERBS: Partial<Record<ModelEvent["hook"], AuditVerb>> = {
  afterCreate: "created",
  afterUpdate: "updated",
  afterDelete: "deleted",
};

const DEFAULT_IGNORE = ["createdAt", "updatedAt", "deletedAt"] as const;

function idOf(
  row: Record<string, unknown>,
  primaryKey: string | undefined
): string | undefined {
  const value = row[primaryKey ?? "id"];
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : undefined;
}

function actorOfRow(
  row: Record<string, unknown>,
  verb: AuditVerb
): string | undefined {
  const value = verb === "created" ? row["createdBy"] : row["updatedBy"];
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** Field changes for one lifecycle event (create/update/delete). */
export function changesFor(
  event: ModelEvent,
  verb: AuditVerb,
  ignore: readonly string[] = DEFAULT_IGNORE
): AuditChanges {
  const row = event.payload as Record<string, unknown>;
  if (Array.isArray(event.payload)) return {};
  if (verb === "created") return diffValues(undefined, row, { ignore });
  if (verb === "deleted") return diffValues(row, undefined, { ignore });
  const before = event.before;
  if (before === undefined) return diffValues(undefined, row, { ignore });
  return diffValues(before, { ...before, ...row }, { ignore });
}

/**
 * Subscribe the audit preset to model lifecycle events. Returns unsubscribe.
 * Only models declared with `audited: true` are recorded.
 */
export function installModelAudit(
  options: AuditPresetOptions = {}
): () => void {
  const ignore = options.ignoreFields ?? DEFAULT_IGNORE;
  return onModelEvent(async (event) => {
    if (event.audited !== true) return;
    const verb = VERBS[event.hook];
    if (verb === undefined) return;
    const log = options.log ?? getAuditLog();
    if (log === undefined || !log.enabled) return;
    const rows = Array.isArray(event.payload) ? event.payload : [event.payload];
    for (const row of rows) {
      // Update payloads are the dirty map only: merge the pre-write snapshot
      // so id/tenant/actor survive.
      const source = { ...event.before, ...row };
      const subjectId = idOf(source, event.primaryKey);
      const actor = actorOfRow(source, verb);
      const tenantId = source["tenantId"];
      await log.record({
        action: options.action?.(event, verb) ?? `${event.model}.${verb}`,
        subject: {
          type: event.model,
          ...(subjectId !== undefined ? { id: subjectId } : {}),
        },
        changes: changesFor(event, verb, ignore),
        ...(actor !== undefined ? { actor } : {}),
        ...(typeof tenantId === "string" && tenantId !== ""
          ? { tenantId }
          : {}),
      });
    }
  });
}
