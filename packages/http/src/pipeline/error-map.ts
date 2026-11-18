// Error mapping — `KwivaError` codes → HTTP status + response shape
// (11-server.md#error-handling). Custom codes register via `registerError`;
// validation issues fold into the `fields` record.

import { KwivaError, type ErrorCode } from "@kwiva/core";

export interface ErrorBody {
  error: {
    code: string;
    message: string;
    requestId?: string;
    fields?: Record<string, unknown>;
  };
}

const STATUS: Record<ErrorCode, number> = {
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
  INTERNAL: 500,
};

const custom = new Map<string, number>();

/** Register a custom error code → HTTP status (app config surface). */
export function registerError(code: string, status: number): void {
  custom.set(code, status);
}

/** HTTP status for an error code (custom registrations win). */
export function statusFor(code: string): number {
  return custom.get(code) ?? (STATUS as Record<string, number>)[code] ?? 500;
}

/** Build the standard error `Response` (returned from any phase). */
export function error(
  code: string,
  message?: string,
  fields?: Record<string, unknown>
): Response {
  const status = statusFor(code);
  const body: ErrorBody = {
    error: {
      code,
      message: message ?? code,
      ...(fields !== undefined ? { fields } : {}),
    },
  };
  return Response.json(body, { status });
}

/** Map a thrown value to an error `Response` (the `onError` phase). */
export function toErrorResponse(error: unknown, requestId?: string): Response {
  if (error instanceof Response) return error;
  const code = error instanceof KwivaError ? error.code : "INTERNAL";
  const message = error instanceof Error ? error.message : "Internal error";
  const fields = error instanceof KwivaError ? error.fields : undefined;
  const body: ErrorBody = {
    error: {
      code,
      message,
      ...(requestId !== undefined ? { requestId } : {}),
      ...(fields !== undefined ? { fields } : {}),
    },
  };
  return Response.json(body, { status: statusFor(code) });
}

export interface StandardIssue {
  message: string;
  path?: ReadonlyArray<PropertyKey | { key: PropertyKey }>;
}

function segmentKey(segment: PropertyKey | { key: PropertyKey }): string {
  if (typeof segment === "object" && segment !== null && "key" in segment) {
    return String(segment.key);
  }
  return String(segment);
}

/** Fold Standard Schema issues into the `fields` record (`a.b` → messages). */
export function issuesToFields(
  issues: ReadonlyArray<StandardIssue>
): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = (issue.path ?? []).map(segmentKey).join(".") || "_";
    const list = fields[key] ?? [];
    list.push(issue.message);
    fields[key] = list;
  }
  return fields;
}
