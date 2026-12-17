// Canonical error → HTTP contract. Shared by @kwivajs/http (thrown → wire) and
// @kwivajs/client (wire → thrown) so a new error code is added in one place.

import { isRecord } from "../guards";
import { KwivaError, type ErrorCode } from "./errors";

/** Canonical status for every framework error code. */
export const ERROR_STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  VALIDATION: 422,
  RATE_LIMITED: 429,
  STORAGE_NOT_FOUND: 404,
  STORAGE_CONFLICT: 409,
  STORAGE_INVALID: 422,
  STORAGE_UNAVAILABLE: 503,
  STORAGE_TENANT_REQUIRED: 400,
  SEARCH_NOT_CONFIGURED: 500,
  MIGRATION: 500,
  CAPABILITY: 500,
  INTERNAL: 500,
};

/** HTTP status for a code (unknown codes are internal errors). */
export function statusForCode(code: string): number {
  return ERROR_STATUS[code as ErrorCode] ?? 500;
}

/**
 * Preference order for reverse mapping: the generic code for a status wins
 * over the domain-specific aliases that share it (INTERNAL over
 * SEARCH_NOT_CONFIGURED for 500, NOT_FOUND over STORAGE_NOT_FOUND for 404).
 */
const CANONICAL_ORDER: ReadonlyArray<ErrorCode> = [
  "BAD_REQUEST",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "VALIDATION",
  "RATE_LIMITED",
  "STORAGE_UNAVAILABLE",
  "INTERNAL",
];

/** Canonical code for a status when the wire shape carries no code. */
export function codeForStatus(status: number, fallback = "INTERNAL"): string {
  for (const code of CANONICAL_ORDER) {
    if (ERROR_STATUS[code] === status) return code;
  }
  for (const [code, mapped] of Object.entries(ERROR_STATUS)) {
    if (mapped === status) return code;
  }
  return fallback;
}

/** The framework wire shape for errors. */
export interface ErrorBody {
  error: {
    code: string;
    message: string;
    requestId?: string;
    fields?: Record<string, unknown>;
  };
}

/** A normalized error, independent of HTTP or the client transport. */
export interface NormalizedError {
  code: string;
  message: string;
  status: number;
  requestId?: string;
  fields?: Record<string, unknown>;
}

function fromRecord(
  value: Record<string, unknown>,
  fallbackStatus: number
): NormalizedError | undefined {
  const nested = isRecord(value["error"]) ? value["error"] : value;
  if (typeof nested["code"] !== "string") return undefined;
  return {
    code: nested["code"],
    message:
      typeof nested["message"] === "string"
        ? nested["message"]
        : nested["code"],
    status:
      typeof value["status"] === "number"
        ? value["status"]
        : typeof nested["status"] === "number"
          ? nested["status"]
          : statusForCode(nested["code"]),
    ...(typeof nested["requestId"] === "string"
      ? { requestId: nested["requestId"] }
      : {}),
    ...(isRecord(nested["fields"]) ? { fields: nested["fields"] } : {}),
  };
}

/**
 * Normalize any thrown/serialized value into the error contract. Accepts
 * `KwivaError`, plain `Error`, and both nested (`{error}`) and flat shapes.
 */
export function normalizeError(
  value: unknown,
  fallbackStatus = 500
): NormalizedError {
  if (value instanceof KwivaError) {
    return {
      code: value.code,
      message: value.message,
      status: statusForCode(value.code),
      ...(value.requestId !== undefined ? { requestId: value.requestId } : {}),
      ...(value.fields !== undefined ? { fields: value.fields } : {}),
    };
  }
  if (value instanceof Error) {
    return { code: "INTERNAL", message: value.message, status: fallbackStatus };
  }
  if (isRecord(value)) {
    const normalized = fromRecord(value, fallbackStatus);
    if (normalized !== undefined) return normalized;
  }
  return {
    code: "INTERNAL",
    message: "Internal error",
    status: fallbackStatus,
  };
}
