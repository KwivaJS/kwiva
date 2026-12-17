// The audit event contract shared by the framework and Panel (ADR-0142).
// One append-only event per recorded action; the hash chain makes edits and
// deletions detectable, redaction happens before hashing.

/** What the action was performed on. */
export interface AuditSubject {
  /** Model/resource name, e.g. `"Post"` or `"panel.preferences"`. */
  readonly type: string;
  /** Record id when the subject is a single row. */
  readonly id?: string;
}

/** One field's before/after pair inside a change set. */
export interface AuditFieldChange {
  readonly from?: unknown;
  readonly to?: unknown;
}

/** Field-keyed change set produced by `diffValues` and the model preset. */
export type AuditChanges = Record<string, AuditFieldChange>;

/** Caller-facing input; actor/tenant default from ambient scopes. */
export interface AuditInput {
  /** Stable verb, e.g. `"invoice.paid"` or `"Post.updated"`. */
  readonly action: string;
  readonly subject: AuditSubject;
  /** Arbitrary JSON-ish payload; redacted before hashing and storage. */
  readonly changes?: unknown;
  /** Override the ambient actor id. */
  readonly actor?: string;
  /** Override the ambient tenant. */
  readonly tenantId?: string;
  /** Override the clock (tests, imports). */
  readonly at?: Date;
}

/** A stored event. `hash` covers every field above plus `prevHash`. */
export interface AuditEvent {
  readonly id: string;
  readonly tenantId?: string;
  readonly actor: string;
  readonly action: string;
  readonly subject: AuditSubject;
  readonly changes?: unknown;
  readonly requestId?: string;
  readonly ip?: string;
  readonly userAgent?: string;
  readonly at: Date;
  /** Hash of the previous event in this tenant's chain (genesis when first). */
  readonly prevHash: string;
  /** SHA-256 over the canonical event payload. */
  readonly hash: string;
}

/** First link of every chain. */
export const AUDIT_GENESIS = "0".repeat(64);

/** Normalize a date-like value to an ISO string. */
export function isoAt(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

/** The fields covered by the event hash, in a stable shape. */
export interface HashableAuditEvent {
  readonly id: string;
  readonly tenantId?: string;
  readonly actor: string;
  readonly action: string;
  readonly subjectType: string;
  readonly subjectId?: string;
  readonly changes?: unknown;
  readonly requestId?: string;
  readonly ip?: string;
  readonly userAgent?: string;
  readonly at: Date | string;
  readonly prevHash: string;
}
