// Shape classification and structural Standard Schema building for the
// derivation helpers. A "plain shape" is a record of field → Standard Schema
// (or a nested shape); it becomes a structural Standard Schema the same way
// `packages/data/src/rest/rest-schema.ts` builds engine-free object shapes:
// `type` + `entries` + a `~standard` surface. Unlike the REST descriptors the
// validate function really validates, delegating each field to its own
// Standard Schema so nested valibot transforms still run.

import { ValidationError } from "@kwivajs/core";
import * as v from "valibot";

import type { StandardSchema } from "../define-controller";
import { issuePath } from "../contract-input";
import type {
  DerivableSchema,
  DerivedSchema,
  PlainShape,
  SectionKey,
} from "./types";

/** Hidden marker separating Kwiva structural shapes from real valibot ones. */
export const STRUCTURAL: unique symbol = Symbol.for(
  "kwiva.http.structural-schema"
);

export interface StructuralSchema extends DerivedSchema {
  readonly [STRUCTURAL]: true;
  readonly type: string;
  readonly entries?: Record<string, unknown>;
  readonly wrapped?: unknown;
}

/** The contract request sections, in pipeline order. */
export const SECTION_KEYS: readonly SectionKey[] = [
  "body",
  "query",
  "params",
  "headers",
  "cookie",
];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function standardOf(
  value: unknown
): { vendor?: unknown; validate?: unknown } | undefined {
  if (!isRecord(value)) return undefined;
  const standard = value["~standard"];
  return isRecord(standard)
    ? (standard as { vendor?: unknown; validate?: unknown })
    : undefined;
}

export function isStandardSchema(value: unknown): value is StandardSchema {
  const standard = standardOf(value);
  return standard !== undefined && typeof standard.validate === "function";
}

export function isStructural(value: unknown): value is StructuralSchema {
  return (
    isRecord(value) &&
    (value as Record<PropertyKey, unknown>)[STRUCTURAL] === true
  );
}

/** A structural object shape (entries map, our own plain-shape output). */
export function isStructuralObject(
  value: unknown
): value is StructuralSchema & { entries: Record<string, unknown> } {
  return (
    isStructural(value) && value.type === "object" && isRecord(value.entries)
  );
}

function isObjectKind(type: unknown): boolean {
  return (
    type === "object" || type === "strict_object" || type === "loose_object"
  );
}

/** A real Valibot object schema (not one of our structural shapes). */
export function isValibotObject(value: unknown): value is Record<
  string,
  unknown
> & {
  type: string;
  entries: Record<string, unknown>;
} {
  if (!isStandardSchema(value) || isStructural(value)) return false;
  if (standardOf(value)?.vendor !== "valibot") return false;
  const record = value as unknown as Record<string, unknown>;
  return (
    record.async !== true &&
    isObjectKind(record.type) &&
    isRecord(record.entries)
  );
}

/** A Valibot schema of any kind (used to choose native wrappers). */
export function isValibotSchema(value: unknown): boolean {
  return (
    isStandardSchema(value) &&
    !isStructural(value) &&
    standardOf(value)?.vendor === "valibot" &&
    typeof (value as { type?: unknown }).type === "string"
  );
}

/** A plain object shape descriptor (not itself a Standard Schema). */
export function isPlainShape(value: unknown): value is PlainShape {
  return isRecord(value) && !isStandardSchema(value) && !isStructural(value);
}

/**
 * Fields of a shape: either a `{ field: schema }` record or the REST-style
 * `{ type: "object", entries: { … } }` structural descriptor.
 */
export function fieldsOfShape(shape: unknown): Record<string, unknown> {
  if (!isRecord(shape)) return {};
  if (shape["type"] === "object" && isRecord(shape["entries"])) {
    return shape["entries"];
  }
  return shape;
}

/** Human-readable schema label used by derivation errors. */
export function describeSchema(schema: unknown): string {
  if (isStandardSchema(schema)) {
    const vendor = standardOf(schema)?.vendor;
    const type = (schema as { type?: unknown }).type;
    const kind = typeof type === "string" ? ` "${type}"` : "";
    return `${typeof vendor === "string" ? vendor : "unknown"}${kind} Standard Schema`;
  }
  if (isRecord(schema)) return "plain object value";
  return schema === null ? "null" : `value of type ${typeof schema}`;
}

/** Reject a schema the helpers cannot derive from, naming helper + schema. */
export function derivationError(
  helper: string,
  schema: unknown,
  where?: string
): ValidationError {
  const at = where === undefined ? "" : ` at ${where}`;
  const asyncHint =
    isRecord(schema) && (schema as { async?: unknown }).async === true
      ? " (async schemas are not supported; use the synchronous builder)"
      : "";
  return new ValidationError(
    `${helper}() cannot derive from ${describeSchema(schema)}${at}${asyncHint}: ` +
      "only Valibot object schemas and plain object shapes are supported"
  );
}

/** Normalize one shape field (Standard Schema or nested shape). */
export function normalizeField(field: unknown): unknown {
  if (isStandardSchema(field) || isStructural(field)) return field;
  if (isPlainShape(field)) return structuralObject(field);
  throw new ValidationError(
    "plain shape fields must be Standard Schemas or nested object shapes " +
      `(got ${describeSchema(field)})`
  );
}

/** Build a structural object Standard Schema from a plain shape. */
export function structuralObject(
  shape: PlainShape | Record<string, unknown>
): StructuralSchema {
  const entries: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(fieldsOfShape(shape))) {
    entries[key] = normalizeField(field);
  }
  return structuralObjectFromEntries(entries);
}

/** Build a structural object Standard Schema from already-normalized entries. */
export function structuralObjectFromEntries(
  entries: Record<string, unknown>
): StructuralSchema {
  return {
    [STRUCTURAL]: true,
    type: "object",
    entries,
    "~standard": {
      version: 1,
      vendor: "valibot",
      validate: (value: unknown) => validateEntries(entries, value),
    },
  } as StructuralSchema;
}

/** Wrap a field so `undefined` passes (`v.optional` or the structural twin). */
export function optionalField(field: unknown): unknown {
  const wrapped = normalizeField(field);
  if (isValibotSchema(wrapped) && !isStructural(wrapped)) {
    return v.optional(wrapped as never);
  }
  return {
    [STRUCTURAL]: true,
    type: "optional",
    wrapped,
    "~standard": {
      version: 1,
      vendor: "valibot",
      validate: (value: unknown) =>
        value === undefined
          ? { value: undefined }
          : (wrapped as StandardSchema)["~standard"].validate(value),
    },
  } satisfies StructuralSchema;
}

interface EntryIssue {
  message: string;
  path: PropertyKey[];
}

async function validateEntries(
  entries: Record<string, unknown>,
  value: unknown
): Promise<{ value: unknown } | { issues: EntryIssue[] }> {
  if (!isRecord(value)) {
    return { issues: [{ message: "Invalid input", path: [] }] };
  }
  const output: Record<string, unknown> = {};
  const issues: EntryIssue[] = [];
  for (const [key, schema] of Object.entries(entries)) {
    const standard = (
      schema as { "~standard"?: { validate?(v: unknown): unknown } }
    )["~standard"];
    if (standard === undefined || typeof standard.validate !== "function") {
      throw new Error(`derived shape field "${key}" is not a Standard Schema`);
    }
    const result = (await standard.validate(value[key])) as
      | { value: unknown }
      | { issues: ReadonlyArray<{ message: string; path?: unknown }> };
    if ("issues" in result) {
      for (const issue of result.issues) {
        issues.push({
          message: issue.message,
          path: [key, ...issuePath(issue.path)],
        });
      }
    } else {
      const parsed = (result as { value: unknown }).value;
      if (parsed !== undefined) output[key] = parsed;
    }
  }
  return issues.length > 0 ? { issues } : { value: output };
}

/** True when every entry is a real valibot schema (rebuildable with v.object). */
export function allValibot(entries: Record<string, unknown>): boolean {
  return Object.values(entries).every(
    (entry) => isValibotSchema(entry) && !isStructural(entry)
  );
}

/** Normalize a derivable value for placement in a contract section. */
export function normalizeDerivable(value: DerivableSchema): unknown {
  return isPlainShape(value) ? structuralObject(value) : value;
}
