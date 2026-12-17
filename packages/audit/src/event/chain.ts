// Hash chaining (ADR-0142): each event commits to the previous event's hash,
// so editing a row, reordering events or deleting one from the middle breaks
// verification. SHA-256 over a canonical (key-sorted) JSON payload.

import {
  AUDIT_GENESIS,
  isoAt,
  type AuditEvent,
  type HashableAuditEvent,
} from "./event";

/** Deterministic JSON: object keys sorted, undefined members omitted. */
export function canonicalize(value: unknown): string {
  if (value === undefined || value === null) return "null";
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (typeof value === "bigint") return JSON.stringify(value.toString());
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalize(item)).join(",")}]`;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const body = entries
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalize(item)}`)
      .join(",");
    return `{${body}}`;
  }
  return JSON.stringify(value);
}

/** Lowercase hex SHA-256 (Web Crypto: Bun, Node and browsers). */
export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** The canonical payload a stored event's hash commits to. */
export function hashPayload(event: HashableAuditEvent): string {
  return canonicalize({
    id: event.id,
    tenantId: event.tenantId ?? null,
    actor: event.actor,
    action: event.action,
    subjectType: event.subjectType,
    subjectId: event.subjectId ?? null,
    changes: event.changes ?? null,
    requestId: event.requestId ?? null,
    ip: event.ip ?? null,
    userAgent: event.userAgent ?? null,
    at: isoAt(event.at),
    prevHash: event.prevHash,
  });
}

/** Recompute one event's hash from its stored payload. */
export function hashEvent(event: HashableAuditEvent): Promise<string> {
  return sha256Hex(hashPayload(event));
}

/** Convert a stored event to the hashable field set. */
export function hashableOf(event: AuditEvent): HashableAuditEvent {
  return {
    id: event.id,
    ...(event.tenantId !== undefined ? { tenantId: event.tenantId } : {}),
    actor: event.actor,
    action: event.action,
    subjectType: event.subject.type,
    ...(event.subject.id !== undefined ? { subjectId: event.subject.id } : {}),
    ...(event.changes !== undefined ? { changes: event.changes } : {}),
    ...(event.requestId !== undefined ? { requestId: event.requestId } : {}),
    ...(event.ip !== undefined ? { ip: event.ip } : {}),
    ...(event.userAgent !== undefined ? { userAgent: event.userAgent } : {}),
    at: event.at,
    prevHash: event.prevHash,
  };
}

export type ChainFailure = "prev-hash" | "hash";

export interface ChainVerification {
  readonly ok: boolean;
  /** Events checked before the result was known (all when ok). */
  readonly checked: number;
  /** Id of the first event that failed verification. */
  readonly brokenAt?: string;
  readonly reason?: ChainFailure;
}

export interface VerifyOptions {
  /**
   * Expected `prevHash` of the oldest retained event. After retention pruning
   * the chain no longer starts at genesis; pass the prune anchor here.
   */
  readonly anchor?: string;
}

function ascending(a: AuditEvent, b: AuditEvent): number {
  const at = a.at.getTime() - b.at.getTime();
  return at !== 0 ? at : a.id.localeCompare(b.id);
}

/**
 * Recompute every hash and validate the link graph (oldest first for stable
 * reporting). A link must point at another event in the set, at the anchor, or
 * at genesis; two children of one event indicate a fork.
 */
export async function verifyAuditChain(
  events: readonly AuditEvent[],
  options: VerifyOptions = {}
): Promise<ChainVerification> {
  const ordered = [...events].sort(ascending);
  const known = new Set(ordered.map((event) => event.hash));
  const anchor = options.anchor ?? AUDIT_GENESIS;
  const children = new Map<string, number>();
  for (const [index, event] of ordered.entries()) {
    if (event.prevHash !== anchor && !known.has(event.prevHash)) {
      return {
        ok: false,
        checked: index,
        brokenAt: event.id,
        reason: "prev-hash",
      };
    }
    const count = (children.get(event.prevHash) ?? 0) + 1;
    if (count > 1) {
      return {
        ok: false,
        checked: index,
        brokenAt: event.id,
        reason: "prev-hash",
      };
    }
    children.set(event.prevHash, count);
    if ((await hashEvent(hashableOf(event))) !== event.hash) {
      return { ok: false, checked: index, brokenAt: event.id, reason: "hash" };
    }
  }
  return { ok: true, checked: ordered.length };
}
