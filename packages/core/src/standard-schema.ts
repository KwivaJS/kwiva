// Shared Standard Schema (v1) reader — the single home for reading a
// `~standard` schema's result. Framework packages that accept validator
// schemas (events, jobs, http) validate through here so the result-shape
// handling and issue folding stay identical.
//
// The seam is structural (shape only): no validator library is imported, so
// valibot/zod/arktype schemas all satisfy `StandardSchema` without this
// package depending on any of them. Issue-path flattening uses the official
// `@standard-schema/utils` helper, sealed here.

import { getDotPath, SchemaError } from "@standard-schema/utils";

/** A single validation issue in Standard Schema shape. */
export interface StandardIssue {
  message: string;
  path?: ReadonlyArray<PropertyKey | { key: PropertyKey }>;
}

/** The Standard Schema result union (exactly one of `value` / `issues`). */
export type StandardResult<T> =
  { readonly value: T } | { readonly issues: ReadonlyArray<StandardIssue> };

/** Minimal structural Standard Schema contract (`~standard` v1). */
export interface StandardSchema<TOutput = unknown> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    validate(value: unknown): unknown;
  };
}

/** Official Standard Schema issue helpers, sealed in @kwiva/core. */
export { getDotPath, SchemaError } from "@standard-schema/utils";

/** Fold Standard Schema issues into a `fields` record (`a.b` → messages). */
export function issuesToFields(
  issues: ReadonlyArray<StandardIssue>
): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = getDotPath(issue as Parameters<typeof getDotPath>[0]) ?? "_";
    const list = fields[key] ?? [];
    list.push(issue.message);
    fields[key] = list;
  }
  return fields;
}

/**
 * Read a Standard Schema: validate `value`, returning either the (possibly
 * coerced) value or the issues. Schemas pin their own result unions, so the
 * raw result is narrowed to `StandardResult`.
 */
export async function validateStandard<T = unknown>(
  schema: StandardSchema,
  value: unknown
): Promise<StandardResult<T>> {
  return (await schema["~standard"].validate(value)) as StandardResult<T>;
}

/**
 * Validate a value, returning the parsed value or throwing `SchemaError` with
 * folded issue paths. Used by page search validation and route contracts.
 */
export async function parseWithSchema<T = unknown>(
  schema: StandardSchema<T>,
  value: unknown
): Promise<T> {
  const result = await validateStandard<T>(schema, value);
  if ("value" in result) return result.value;
  throw new SchemaError(result.issues);
}

/** Outcome of a synchronous parse attempt (see `tryParseWithSchemaSync`). */
export type SyncParseResult<T> =
  | { readonly state: "value"; readonly value: T }
  | { readonly state: "invalid"; readonly issues: ReadonlyArray<StandardIssue> }
  | { readonly state: "async" };

function isThenable(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === "object" &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

/**
 * Synchronous parse for schemas whose `validate` returns a result directly
 * (valibot/zod without async refinements). Returns `{ state: "async" }`
 * when the schema answers with a promise — callers fall back to the async
 * path. Validators are pure by contract, so calling during render is safe.
 */
export function tryParseWithSchemaSync<T = unknown>(
  schema: StandardSchema<T>,
  value: unknown
): SyncParseResult<T> {
  const result: unknown = schema["~standard"].validate(value);
  if (isThenable(result)) return { state: "async" };
  const standard = result as StandardResult<T>;
  if ("value" in standard) return { state: "value", value: standard.value };
  return { state: "invalid", issues: standard.issues };
}
