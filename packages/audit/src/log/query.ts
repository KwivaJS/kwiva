// Query surface (ADR-0142): tenant-scoped, filterable by actor/action/subject
// and time, keyset-ish cursor pagination over the newest-first order.
//
// The row store only guarantees equality filters, so the cursor carries the
// offset plus the last event's (at, id) identity: a client that sees a shifted
// page can detect it by the anchor. Inserts at the head between pages are the
// one documented limitation (ADR-0142).

import type { AuditEvent } from "../event";

export const DEFAULT_AUDIT_PAGE = 50;
export const MAX_AUDIT_PAGE = 200;

export interface AuditQuery {
  /** Tenant scope; omit only for platform-wide reads. */
  readonly tenantId?: string;
  readonly actor?: string;
  readonly action?: string;
  readonly subjectType?: string;
  readonly subjectId?: string;
  /** Inclusive lower bound on `at`. */
  readonly from?: Date;
  /** Inclusive upper bound on `at`. */
  readonly to?: Date;
  readonly limit?: number;
  /** Opaque token returned as `nextCursor` by a previous page. */
  readonly cursor?: string;
}

export interface AuditPage {
  readonly events: readonly AuditEvent[];
  readonly nextCursor?: string;
}

interface CursorPayload {
  readonly at: string;
  readonly id: string;
  readonly offset: number;
}

function encode(value: CursorPayload): string {
  const json = JSON.stringify(value);
  const base = btoa(json).replace(/\+/g, "-").replace(/\//g, "_");
  return base.replace(/=+$/, "");
}

function decode(cursor: string): CursorPayload | undefined {
  try {
    const padded = cursor.replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, "="));
    const parsed = JSON.parse(json) as Partial<CursorPayload>;
    if (
      typeof parsed.at !== "string" ||
      typeof parsed.id !== "string" ||
      typeof parsed.offset !== "number"
    ) {
      return undefined;
    }
    return { at: parsed.at, id: parsed.id, offset: parsed.offset };
  } catch {
    return undefined;
  }
}

/** Cursor for the page that ends at `event`, given how many rows preceded it. */
export function cursorFor(event: AuditEvent, offset: number): string {
  return encode({ at: event.at.toISOString(), id: event.id, offset });
}

/** Decoded offset of a cursor (0 when absent or malformed). */
export function cursorOffset(cursor: string | undefined): number {
  if (cursor === undefined) return 0;
  return decode(cursor)?.offset ?? 0;
}

/** Page size clamped to the configured contract. */
export function pageSize(limit: number | undefined): number {
  if (limit === undefined) return DEFAULT_AUDIT_PAGE;
  return Math.min(MAX_AUDIT_PAGE, Math.max(1, Math.trunc(limit)));
}

/** In-memory predicates the store cannot express (time range). */
export function matchesQuery(event: AuditEvent, query: AuditQuery): boolean {
  if (query.from !== undefined && event.at.getTime() < query.from.getTime()) {
    return false;
  }
  if (query.to !== undefined && event.at.getTime() > query.to.getTime()) {
    return false;
  }
  return true;
}

/** Equality filters handed to the row store. */
export function storeFilter(
  query: AuditQuery
): Record<string, string | number | undefined> {
  return {
    tenantId: query.tenantId,
    actor: query.actor,
    action: query.action,
    subjectType: query.subjectType,
    subjectId: query.subjectId,
  };
}
