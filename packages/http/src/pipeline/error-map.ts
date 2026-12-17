// Error mapping — `KwivaError` codes → HTTP status + response shape
// (11-server.md#error-handling). Custom codes register via `registerError`;
// validation issues fold into the `fields` record.

import { normalizeError, statusForCode, type ErrorBody } from "@kwivajs/core";

export type { ErrorBody } from "@kwivajs/core";

const custom = new Map<string, number>();

/** Register a custom error code → HTTP status (app config surface). */
export function registerError(code: string, status: number): void {
  custom.set(code, status);
}

/** HTTP status for an error code (custom registrations win). */
export function statusFor(code: string): number {
  return custom.get(code) ?? statusForCode(code);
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
  const normalized = normalizeError(error);
  const body: ErrorBody = {
    error: {
      code: normalized.code,
      message: normalized.message,
      ...(requestId !== undefined ? { requestId } : {}),
      ...(normalized.requestId !== undefined
        ? { requestId: normalized.requestId }
        : {}),
      ...(normalized.fields !== undefined ? { fields: normalized.fields } : {}),
    },
  };
  return Response.json(body, { status: statusFor(normalized.code) });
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
