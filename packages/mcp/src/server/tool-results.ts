// Tool result helpers — every failure is a tool error, never an HTTP 500
// (ADR-0021 D4/D5). The error code is always present in the text payload.

import { KwivaError } from "@kwivajs/core";

import type { McpToolResult } from "../contract/types";

function isToolResult(value: unknown): value is McpToolResult {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<McpToolResult>;
  return (
    Array.isArray(candidate.content) &&
    candidate.content.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        item.type === "text" &&
        typeof item.text === "string"
    )
  );
}

/** Build a structured tool error with a stable `code` in its text payload. */
export function toolError(
  code: string,
  message: string,
  fields?: Record<string, unknown>
): McpToolResult {
  const payload = {
    code,
    message,
    ...(fields === undefined ? {} : { fields }),
  };
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

/** Normalize an arbitrary handler return value into a tool result. */
export function normalizeHandlerResult(value: unknown): McpToolResult {
  if (isToolResult(value)) return value;
  if (typeof value === "string") {
    return { content: [{ type: "text", text: value }] };
  }
  return {
    content: [{ type: "text", text: JSON.stringify(value ?? null) }],
  };
}

/** Map a thrown exception to a tool error without leaking a stack trace. */
export function toolErrorFromException(error: unknown): McpToolResult {
  if (error instanceof KwivaError) {
    return toolError(error.code, error.message, error.fields);
  }
  return toolError(
    "INTERNAL",
    error instanceof Error ? error.message : String(error)
  );
}
