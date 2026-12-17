// Error normalization for client calls (wire value → framework shape).
//
// Kept out of `client.ts` so the transport scope and the error contract stay
// separate files; `client.ts` re-exports this name for the existing surface.

import { codeForStatus, normalizeError } from "@kwivajs/core/errors";
import { isRecord } from "@kwivajs/core/guards";

import type { ClientErrorShape } from "./config";

/** Normalize an HTTP failure into the framework error shape (then throw). */
export function toClientError(
  status: number,
  value: unknown
): ClientErrorShape {
  const normalized = normalizeError(value, status);
  return {
    code:
      isRecord(value) && normalized.code === "INTERNAL"
        ? codeForStatus(status)
        : normalized.code,
    message:
      normalized.message === "Internal error"
        ? `Request failed with status ${String(status)}`
        : normalized.message,
    status: normalized.status,
    ...(normalized.requestId !== undefined
      ? { requestId: normalized.requestId }
      : {}),
    ...(normalized.fields !== undefined ? { fields: normalized.fields } : {}),
  };
}
