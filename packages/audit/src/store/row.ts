// Event ↔ row mapping for the audit table. Rows are flat and JSON-safe; the
// event contract keeps `subject` nested and `at` a Date.

import type { AuditEvent } from "../event";
import { isoAt } from "../event";
import type { AuditRow } from "./store";

/** Flatten one event into the stored row shape. */
export function rowOf(event: AuditEvent): AuditRow {
  return {
    id: event.id,
    // Always a string: "" partitions the global (no-tenant) chain so the
    // equality-only store can address it.
    tenantId: event.tenantId ?? "",
    actor: event.actor,
    action: event.action,
    subjectType: event.subject.type,
    ...(event.subject.id !== undefined ? { subjectId: event.subject.id } : {}),
    ...(event.changes !== undefined ? { changes: event.changes } : {}),
    ...(event.requestId !== undefined ? { requestId: event.requestId } : {}),
    ...(event.ip !== undefined ? { ip: event.ip } : {}),
    ...(event.userAgent !== undefined ? { userAgent: event.userAgent } : {}),
    at: event.at.toISOString(),
    prevHash: event.prevHash,
    hash: event.hash,
  };
}

/** Rebuild the event contract from a stored row (model rows may hold Dates). */
export function eventOf(row: AuditRow): AuditEvent {
  const tenantId = row["tenantId"];
  const subjectId = row["subjectId"];
  const changes = row["changes"];
  const requestId = row["requestId"];
  const ip = row["ip"];
  const userAgent = row["userAgent"];
  return {
    id: String(row["id"] ?? ""),
    ...(typeof tenantId === "string" && tenantId !== "" ? { tenantId } : {}),
    actor: String(row["actor"] ?? ""),
    action: String(row["action"] ?? ""),
    subject: {
      type: String(row["subjectType"] ?? ""),
      ...(subjectId !== undefined && subjectId !== null
        ? { id: String(subjectId) }
        : {}),
    },
    ...(changes !== undefined && changes !== null ? { changes } : {}),
    ...(requestId !== undefined && requestId !== null
      ? { requestId: String(requestId) }
      : {}),
    ...(ip !== undefined && ip !== null ? { ip: String(ip) } : {}),
    ...(userAgent !== undefined && userAgent !== null
      ? { userAgent: String(userAgent) }
      : {}),
    at: new Date(isoAt(row["at"] as string | Date)),
    prevHash: String(row["prevHash"] ?? ""),
    hash: String(row["hash"] ?? ""),
  };
}

/** Timestamp of a row (falls back to createdAt), or undefined. */
export function stampOf(row: AuditRow, field = "at"): number | undefined {
  const raw = row[field] ?? row["createdAt"];
  if (raw === undefined) return undefined;
  const stamp = new Date(raw as string | Date).getTime();
  return Number.isNaN(stamp) ? undefined : stamp;
}
