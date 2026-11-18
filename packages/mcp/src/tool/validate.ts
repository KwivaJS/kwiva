// Tool input validation — produces a Kwiva `fields` payload for tool errors
// (ADR-0021 D5). The adapter registers a pass-through display schema so this
// is the single source of truth for argument validation.

import type {
  McpFieldMap,
  McpInput,
  McpJsonField,
  McpStandardSchema,
} from "../contract/types";

export interface McpValidationSuccess {
  ok: true;
  value: Record<string, unknown>;
}

export interface McpValidationFailure {
  ok: false;
  fields: Record<string, string>;
  message: string;
}

export type McpValidationResult = McpValidationSuccess | McpValidationFailure;

function isStandardSchema(input: McpInput): input is McpStandardSchema {
  return typeof input === "object" && input !== null && "~standard" in input;
}

function typeOf(value: unknown): string {
  if (Array.isArray(value)) return "array";
  if (value === null) return "null";
  return typeof value;
}

function matchesType(value: unknown, field: McpJsonField): boolean {
  const actual = typeOf(value);
  if (field.type === "integer") {
    return actual === "number" && Number.isInteger(value);
  }
  if (field.type === "array") {
    if (actual !== "array") return false;
    if (field.items === undefined) return true;
    return (value as unknown[]).every((item) =>
      matchesType(item, field.items!)
    );
  }
  if (field.type === "object") {
    if (actual !== "object") return false;
    if (field.properties === undefined) return true;
    return Object.keys(field.properties).every((key) => {
      const sub = field.properties![key];
      if (sub === undefined) return true;
      const child = (value as Record<string, unknown>)[key];
      return sub.required !== true || child !== undefined;
    });
  }
  return actual === field.type;
}

function failure(fields: Record<string, string>): McpValidationFailure {
  return { ok: false, fields, message: "Input validation failed" };
}

function validateFieldMap(
  fields: McpFieldMap,
  raw: unknown
): McpValidationResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return failure({ _: "expected an object" });
  }
  const value = raw as Record<string, unknown>;
  const issues: Record<string, string> = {};
  for (const [key, field] of Object.entries(fields)) {
    const provided = value[key];
    if (provided === undefined) {
      if (field.required === true) issues[key] = "required";
      continue;
    }
    if (!matchesType(provided, field)) {
      issues[key] = `expected ${field.type}`;
      continue;
    }
    if (field.enum !== undefined && !field.enum.includes(String(provided))) {
      issues[key] = `must be one of ${field.enum.join(", ")}`;
    }
  }
  return Object.keys(issues).length === 0
    ? { ok: true, value }
    : failure(issues);
}

function issueKey(path: ReadonlyArray<string | number> | undefined): string {
  return path === undefined || path.length === 0
    ? "_"
    : path.map((part) => String(part)).join(".");
}

async function validateStandard(
  schema: McpStandardSchema,
  raw: unknown
): Promise<McpValidationResult> {
  const result = await schema["~standard"].validate(raw);
  if (result.issues !== undefined) {
    const fields: Record<string, string> = {};
    for (const issue of result.issues) {
      fields[issueKey(issue.path)] = issue.message;
    }
    return failure(fields);
  }
  const value = result.value;
  return {
    ok: true,
    value:
      typeof value === "object" && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {},
  };
}

/** Validate raw tool arguments against the tool's Kwiva-owned input schema. */
export async function validateToolInput(
  input: McpInput,
  raw: unknown
): Promise<McpValidationResult> {
  if (isStandardSchema(input)) return validateStandard(input, raw);
  return validateFieldMap(input, raw);
}
