// Audit configuration section (ADR-0142) — plain config, no factory.
//
// `src/config/audit.ts` is loaded by `defineConfig({ audit: ... })`. Validation
// fails fast with a KwivaError so a bad store or retention value never reaches
// the append path. Zero `retentionDays` means "keep forever".

import { ValidationError } from "@kwivajs/core";

export const AUDIT_STORES = ["database", "memory"] as const;

export type AuditStoreKind = (typeof AUDIT_STORES)[number];

export interface AuditConfig {
  /** Append audit events at all (the sink itself is still constructible). */
  readonly enabled: boolean;
  /** Default store for the framework runtime; Panel mounts the database one. */
  readonly store: AuditStoreKind;
  /** Days retained before the prune job deletes an event; 0 keeps forever. */
  readonly retentionDays: number;
  /** Key fragments redacted (case-insensitive) before hashing and storage. */
  readonly redactKeys: readonly string[];
  /** Capture the client IP from the ambient request. */
  readonly includeIp: boolean;
  /** Capture the user-agent from the ambient request. */
  readonly includeUserAgent: boolean;
}

/** Defaults: enabled, database-backed, one year, standard secret keys. */
export const DEFAULT_AUDIT_CONFIG: AuditConfig = Object.freeze({
  enabled: true,
  store: "database",
  retentionDays: 365,
  redactKeys: Object.freeze(["password", "token", "secret"]),
  includeIp: false,
  includeUserAgent: false,
});

function fail(field: string, message: string): never {
  throw new ValidationError(`audit.${field} ${message}`, {
    fields: { [`audit.${field}`]: [message] },
  });
}

function bool(value: unknown, field: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") fail(field, "must be a boolean");
  return value;
}

function store(value: unknown): AuditStoreKind {
  if (value === undefined) return DEFAULT_AUDIT_CONFIG.store;
  if (
    typeof value !== "string" ||
    !(AUDIT_STORES as readonly string[]).includes(value)
  ) {
    fail("store", `must be one of ${AUDIT_STORES.join(", ")}`);
  }
  return value as AuditStoreKind;
}

function retention(value: unknown): number {
  if (value === undefined) return DEFAULT_AUDIT_CONFIG.retentionDays;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    fail("retentionDays", "must be a non-negative integer");
  }
  return value;
}

function redactKeys(value: unknown): readonly string[] {
  if (value === undefined) return DEFAULT_AUDIT_CONFIG.redactKeys;
  if (!Array.isArray(value)) fail("redactKeys", "must be a string array");
  const keys: string[] = [];
  for (const key of value) {
    if (typeof key !== "string" || key.length === 0) {
      fail("redactKeys[]", "must be a non-empty string");
    }
    if (!keys.includes(key)) keys.push(key);
  }
  return Object.freeze(keys);
}

function section(input: unknown): Record<string, unknown> {
  if (input === undefined || input === null) return {};
  if (typeof input !== "object" || Array.isArray(input)) {
    fail("config", "must be an object");
  }
  return input as Record<string, unknown>;
}

/** Validate a partial section and fill every default (deep-frozen). */
export function validateAuditConfig(input?: unknown): AuditConfig {
  const raw = section(input);
  return Object.freeze({
    enabled: bool(raw["enabled"], "enabled", DEFAULT_AUDIT_CONFIG.enabled),
    store: store(raw["store"]),
    retentionDays: retention(raw["retentionDays"]),
    redactKeys: redactKeys(raw["redactKeys"]),
    includeIp: bool(
      raw["includeIp"],
      "includeIp",
      DEFAULT_AUDIT_CONFIG.includeIp
    ),
    includeUserAgent: bool(
      raw["includeUserAgent"],
      "includeUserAgent",
      DEFAULT_AUDIT_CONFIG.includeUserAgent
    ),
  });
}
